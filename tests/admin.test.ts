import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
	formatAdminNumber,
	formatNumericInput,
	formatToman,
	getTomanToStoreFactor,
	parseNumericInputDigits,
	storePriceToFormattedToman,
	storePriceToTomanNumber,
	tomanInputToStorePrice,
} from "../shared/utils/adminCurrency.ts";
import {
	parseDescriptionToList,
	serializeDescriptionList,
} from "../shared/utils/adminDescription.ts";
import {
	deriveSigningKey,
	isHttpsProtoHeader,
	isSameOriginRequest,
	parseWpAdminUpstreamError,
	resolveClientIp,
	resolveWpAdminSecret,
	sanitizeUpstreamErrorMessage,
	signAdminToken,
	verifyAdminToken,
} from "../server/utils/adminToken.ts";
import { formatJalaliDate } from "../shared/helpers/index.js";
import type { AdminSessionPayload, AdminUser } from "../shared/types/admin.ts";
import {
	adminLoginSchema,
	createProductSchema,
	listOrdersQuerySchema,
	listProductsQuerySchema,
	updateOrderSchema,
	updateProductSchema,
} from "../server/utils/adminSchemas.ts";
import {
	buildAdminListQuery,
	parseQueryPage,
	parseQueryString,
} from "../shared/utils/adminQuery.ts";
import { isCatalogCacheKey } from "../server/utils/cacheInvalidation.ts";
import {
	ADMIN_ORDER_STATUS_OPTIONS,
	ADMIN_ORDER_STATUS_TABS,
	getOrderStatusInfo,
} from "../shared/utils/adminOrderStatus.ts";
import {
	buildAttributeNamePatch,
	buildVariationComboSignature,
	buildVariationStockQuantityPatch,
	buildVariationStockStatusPatch,
	normalizeVariationAttributeKey,
	removeVariationAttributeKey,
	renameVariationAttributeKey,
} from "../shared/utils/adminVariations.ts";

describe("adminCurrency utilities", () => {
	it("converts IRR (Rial) prices to Toman and back accurately", () => {
		assert.equal(getTomanToStoreFactor("IRR"), 10);
		assert.equal(storePriceToTomanNumber("1500000", "IRR"), 150000);
		assert.equal(storePriceToFormattedToman("1500000", "IRR"), "۱۵۰,۰۰۰");
		assert.equal(tomanInputToStorePrice("۱۵۰,۰۰۰", "IRR"), "1500000");
		assert.equal(tomanInputToStorePrice("250000", "IRR"), "2500000");
	});

	it("handles IRT / TOMAN 1:1 without multiplying by 10", () => {
		assert.equal(getTomanToStoreFactor("IRT"), 1);
		assert.equal(storePriceToTomanNumber("150000", "IRT"), 150000);
		assert.equal(tomanInputToStorePrice("۱۵۰,۰۰۰", "IRT"), "150000");
	});

	it("handles empty, negative, and malformed values safely", () => {
		assert.equal(storePriceToTomanNumber(null, "IRR"), null);
		assert.equal(storePriceToTomanNumber("", "IRR"), null);
		assert.equal(storePriceToFormattedToman("", "IRR"), "—");
		assert.equal(tomanInputToStorePrice("", "IRR"), "");
		assert.equal(tomanInputToStorePrice("-150000", "IRR"), "");
		assert.equal(tomanInputToStorePrice("-۱۵۰,۰۰۰", "IRR"), "");
		assert.equal(tomanInputToStorePrice("12.34.56", "IRR"), "");
		assert.equal(tomanInputToStorePrice("abc", "IRR"), "");
		assert.equal(formatToman(0), "۰");
	});

	it("formats admin counts and numeric inputs with thousand separators", () => {
		assert.equal(formatAdminNumber(0), "۰");
		assert.equal(formatAdminNumber(1250), "۱,۲۵۰");
		assert.equal(formatAdminNumber(1250000), "۱,۲۵۰,۰۰۰");
		assert.equal(formatAdminNumber(1250, { persianDigits: false }), "1,250");
		assert.equal(formatAdminNumber("۱۲۵۰۰"), "۱۲,۵۰۰");
		assert.equal(parseNumericInputDigits("۱,۲۵۰,۰۰۰"), "1250000");
		assert.equal(formatNumericInput("1250000"), "1,250,000");
		assert.equal(formatNumericInput("۱۲۵۰۰۰۰"), "1,250,000");
		assert.equal(formatNumericInput("00000"), "00,000");
		assert.equal(formatNumericInput("abc"), "");
	});
});

describe("adminDescription <ul><li> list editor helpers", () => {
	it("serializes bullet items into escaped <ul><li> HTML and omits blank rows", () => {
		assert.equal(serializeDescriptionList(["", "   "]), "");
		assert.equal(
			serializeDescriptionList([
				"جنس پارچه: کتان & پنبه",
				"  ",
				"وزن < 2 کیلوگرم",
			]),
			"<ul>\n<li>جنس پارچه: کتان &amp; پنبه</li>\n<li>وزن &lt; 2 کیلوگرم</li>\n</ul>",
		);
	});

	it("parses clean <ul><li> HTML and plain text losslessly", () => {
		const fromUl = parseDescriptionToList(
			"<ul>\n<li>ویژگی اول &amp; دوم</li>\n<li>مناسب بدو تولد</li>\n</ul>",
		);
		assert.deepEqual(fromUl, {
			items: ["ویژگی اول & دوم", "مناسب بدو تولد"],
			isLossless: true,
		});

		const fromPlain = parseDescriptionToList("- مورد اول\n• مورد دوم\nمورد سوم");
		assert.deepEqual(fromPlain, {
			items: ["مورد اول", "مورد دوم", "مورد سوم"],
			isLossless: true,
		});

		assert.deepEqual(parseDescriptionToList(""), { items: [], isLossless: true });
	});

	it("flags complex legacy HTML as non-lossless so raw HTML mode preserves it", () => {
		const complex = "<h2>مشخصات</h2><p>توضیح <strong>مهم</strong></p><ul><li>مورد ۱</li></ul>";
		const parsed = parseDescriptionToList(complex);
		assert.equal(parsed.isLossless, false);
		assert.deepEqual(parsed.items, ["مورد ۱"]);
	});
});

describe("adminAuth HMAC token signing and verification", () => {
	const testUser: AdminUser = {
		id: 1,
		username: "admin",
		displayName: "مدیر فروشگاه",
		email: "admin@example.com",
		roles: ["administrator"],
	};
	const dummySessionSecret = "dummy-admin-session-secret-0123456789abcdef";
	const dummyOtherSecret = "dummy-other-session-secret-fedcba9876543210";
	const dummySessionSig = "a1b2c3d4e5f60718293a4b5c6d7e8f90";

	it("enforces dedicated >=32 char signing secret with no checkout fallback", () => {
		const dedicated = deriveSigningKey(dummySessionSecret);
		assert.ok(Buffer.isBuffer(dedicated) && dedicated.length === 32);
		assert.throws(() => deriveSigningKey(""));
		assert.throws(() => deriveSigningKey("too-short-secret-31-chars-12345"));
	});

	it("verifies valid tokens with sessionSig and rejects expired, tampered, or unsigned-session tokens", () => {
		const key = deriveSigningKey(dummySessionSecret);
		const now = 1_700_000_000;
		const token = signAdminToken(testUser, key, dummySessionSig, now);

		const decoded: AdminSessionPayload | null = verifyAdminToken(token, key, now + 60);
		assert.ok(decoded);
		assert.equal(decoded.id, 1);
		assert.equal(decoded.username, "admin");
		assert.equal(decoded.sessionSig, dummySessionSig);
		assert.equal(typeof decoded.jti, "string");
		assert.ok(decoded.jti.length >= 16);

		// Different tokens get distinct jti values
		const token2 = signAdminToken(testUser, key, dummySessionSig, now);
		const decoded2 = verifyAdminToken(token2, key, now + 60);
		assert.ok(decoded2);
		assert.notEqual(decoded.jti, decoded2.jti);

		// Missing or too-short sessionSig is rejected on sign
		assert.throws(() => signAdminToken(testUser, key, "", now));
		assert.throws(() => signAdminToken(testUser, key, "short-sig", now));

		// Expired after 24 hours
		assert.equal(verifyAdminToken(token, key, now + 60 * 60 * 24 + 1), null);

		// Tampered signature
		const [payloadPart, sigPart] = token.split(".");
		const tamperedSig = `${payloadPart}.${sigPart.slice(0, -2)}aa`;
		assert.equal(verifyAdminToken(tamperedSig, key, now + 10), null);

		// Tampered payload
		const fakePayload = Buffer.from(
			JSON.stringify({
				...testUser,
				id: 99,
				sessionSig: dummySessionSig,
				exp: now + 9999,
				jti: "fake-jti",
			}),
		).toString("base64url");
		assert.equal(verifyAdminToken(`${fakePayload}.${sigPart}`, key, now + 10), null);

		// Wrong key
		const otherKey = deriveSigningKey(dummyOtherSecret);
		assert.equal(verifyAdminToken(token, otherKey, now + 10), null);
	});

	it("accepts shop_manager role and rejects tokens without administrator/shop_manager roles", () => {
		const key = deriveSigningKey(dummySessionSecret);
		const now = 1_700_000_000;

		const managerToken = signAdminToken(
			{ ...testUser, roles: ["shop_manager"] },
			key,
			dummySessionSig,
			now,
		);
		assert.ok(verifyAdminToken(managerToken, key, now + 10));

		const customerToken = signAdminToken(
			{ ...testUser, roles: ["customer"] },
			key,
			dummySessionSig,
			now,
		);
		assert.equal(verifyAdminToken(customerToken, key, now + 10), null);

		const subscriberToken = signAdminToken(
			{ ...testUser, roles: ["subscriber"] },
			key,
			dummySessionSig,
			now,
		);
		assert.equal(verifyAdminToken(subscriberToken, key, now + 10), null);

		const emptyRolesToken = signAdminToken({ ...testUser, roles: [] }, key, dummySessionSig, now);
		assert.equal(verifyAdminToken(emptyRolesToken, key, now + 10), null);
	});

	it("enforces dedicated >=32 char WP admin secret with no fallback", () => {
		const validAdminSecret = "dummy-wp-admin-secret-0123456789abcdef";
		assert.equal(resolveWpAdminSecret(validAdminSecret), validAdminSecret);
		assert.equal(resolveWpAdminSecret(`  ${validAdminSecret}  `), validAdminSecret);
		assert.equal(resolveWpAdminSecret("short-wp-secret-under-32"), "");
		assert.equal(resolveWpAdminSecret(""), "");
	});

	it("resolves client IP safely behind Cloudflare, Nginx/Liara, and multi-hop X-Forwarded-For", () => {
		assert.equal(
			resolveClientIp({
				cfConnectingIp: "198.51.100.10",
				xForwardedFor: "203.0.113.99, 198.51.100.10",
			}),
			"198.51.100.10",
		);
		assert.equal(
			resolveClientIp({
				xRealIp: "198.51.100.20",
				xForwardedFor: "1.2.3.4, 198.51.100.20",
			}),
			"198.51.100.20",
		);
		// Spoofed leftmost X-Forwarded-For is ignored in favor of rightmost public hop
		assert.equal(
			resolveClientIp({
				xForwardedFor: "203.0.113.5, 198.51.100.30, 10.0.0.5",
			}),
			"198.51.100.30",
		);
		assert.equal(
			resolveClientIp({
				remoteAddress: "::ffff:192.0.2.44",
			}),
			"192.0.2.44",
		);
		assert.equal(resolveClientIp({}), "unknown");
	});

	it("sanitizes upstream HTML/PHP traces and maps timeouts to 504", () => {
		const htmlErr = parseWpAdminUpstreamError({
			response: { status: 502, _data: "<html><body><h1>502 Bad Gateway</h1></body></html>" },
		});
		assert.equal(htmlErr.statusCode, 502);
		assert.equal(htmlErr.message.includes("<html"), false);

		const phpTraceErr = parseWpAdminUpstreamError({
			response: {
				status: 500,
				_data: JSON.stringify({
					code: "internal_error",
					message: "Fatal error: Uncaught Exception in /var/www/wp-content/mu-plugins/headless-admin-api.php on line 42",
				}),
			},
		});
		assert.equal(phpTraceErr.statusCode, 500);
		assert.equal(phpTraceErr.message.includes("wp-content"), false);
		assert.equal(
			sanitizeUpstreamErrorMessage("<b>Broken</b>", "خطای امن"),
			"خطای امن",
		);

		const cleanErr = parseWpAdminUpstreamError({
			response: {
				status: 400,
				_data: JSON.stringify({ code: "duplicate_sku", message: "کد کالا تکراری است" }),
			},
		});
		assert.equal(cleanErr.statusCode, 400);
		assert.equal(cleanErr.code, "duplicate_sku");
		assert.equal(cleanErr.message, "کد کالا تکراری است");

		const timeoutErr = parseWpAdminUpstreamError({
			name: "TimeoutError",
			message: "The operation was aborted due to timeout",
		});
		assert.equal(timeoutErr.statusCode, 504);
		assert.equal(timeoutErr.code, "wp_admin_timeout");
	});

	it("enforces same-origin CSRF check on mutating methods and allows safe methods", () => {
		// Safe GET bypasses Origin/Referer checks
		assert.equal(
			isSameOriginRequest({ method: "GET", hostHeader: "shahrsismoony.ir" }),
			true,
		);
		assert.equal(
			isSameOriginRequest({
				method: "HEAD",
				originHeader: "https://evil.example",
				hostHeader: "shahrsismoony.ir",
			}),
			true,
		);

		// Valid same-origin Origin header
		assert.equal(
			isSameOriginRequest({
				method: "POST",
				originHeader: "https://shahrsismoony.ir",
				hostHeader: "shahrsismoony.ir",
			}),
			true,
		);

		// Valid reverse-proxy x-forwarded-host match
		assert.equal(
			isSameOriginRequest({
				method: "PATCH",
				originHeader: "https://shahrsismoony.ir",
				hostHeader: "127.0.0.1:3000",
				forwardedHostHeader: "shahrsismoony.ir",
			}),
			true,
		);

		// Valid Referer fallback when Origin is absent
		assert.equal(
			isSameOriginRequest({
				method: "DELETE",
				refererHeader: "https://shahrsismoony.ir/admin/products/12",
				hostHeader: "shahrsismoony.ir",
			}),
			true,
		);

		// Rejects cross-origin Origin
		assert.equal(
			isSameOriginRequest({
				method: "POST",
				originHeader: "https://evil.example",
				hostHeader: "shahrsismoony.ir",
			}),
			false,
		);

		// Rejects Origin: null or missing Origin + Referer on mutating requests
		assert.equal(
			isSameOriginRequest({
				method: "POST",
				originHeader: "null",
				hostHeader: "shahrsismoony.ir",
			}),
			false,
		);
		assert.equal(
			isSameOriginRequest({
				method: "POST",
				hostHeader: "shahrsismoony.ir",
			}),
			false,
		);

		// Validates x-forwarded-host against configured siteUrl and parses x-forwarded-proto strictly
		assert.equal(
			isSameOriginRequest({
				method: "POST",
				originHeader: "https://evil.example",
				hostHeader: "127.0.0.1:3000",
				forwardedHostHeader: "evil.example",
				siteUrl: "https://shahrsismoony.ir",
			}),
			false,
		);
		assert.equal(
			isSameOriginRequest({
				method: "POST",
				originHeader: "https://shahrsismoony.ir",
				hostHeader: "127.0.0.1:3000",
				forwardedHostHeader: "evil.example, shahrsismoony.ir",
				siteUrl: "https://shahrsismoony.ir",
			}),
			true,
		);
		assert.equal(isHttpsProtoHeader("https"), true);
		assert.equal(isHttpsProtoHeader("HTTPS, http"), true);
		assert.equal(isHttpsProtoHeader("http, https"), false);
		assert.equal(isHttpsProtoHeader("not-https"), false);
		assert.equal(isHttpsProtoHeader(undefined), false);
	});
});

describe("adminSchemas validation and normalization", () => {
	it("validates login credentials", () => {
		assert.equal(adminLoginSchema.safeParse({ username: "", password: "123" }).success, false);
		assert.equal(adminLoginSchema.safeParse({ username: "admin", password: "secret" }).success, true);
	});

	it("normalizes Persian digits in product prices and stock", () => {
		const res = createProductSchema.safeParse({
			name: "کالسکه نوزاد",
			regular_price: "۱۲۵۰۰۰۰",
			sale_price: "۹۹۰۰۰۰",
			stock_quantity: "۱۲",
		});
		assert.equal(res.success, true);
		if (res.success) {
			assert.equal(res.data.type, "simple");
			assert.equal(res.data.status, "publish");
			assert.equal(res.data.featured, false);
			assert.equal(res.data.sync_variations, true);
			assert.equal(res.data.regular_price, "1250000");
			assert.equal(res.data.sale_price, "990000");
			assert.equal(res.data.stock_quantity, 12);
		}
	});

	it("rejects negative/malformed prices and stock, and sale_price without valid regular_price", () => {
		assert.equal(
			createProductSchema.safeParse({
				name: "کالسکه نوزاد",
				regular_price: "-100000",
			}).success,
			false,
		);
		assert.equal(
			createProductSchema.safeParse({
				name: "کالسکه نوزاد",
				regular_price: "12.34.56",
			}).success,
			false,
		);
		assert.equal(
			createProductSchema.safeParse({
				name: "کالسکه نوزاد",
				stock_quantity: "-5",
			}).success,
			false,
		);
		assert.equal(
			createProductSchema.safeParse({
				name: "کالسکه نوزاد",
				regular_price: "",
				sale_price: "500000",
			}).success,
			false,
		);
		assert.equal(
			createProductSchema.safeParse({
				name: "کالسکه نوزاد",
				regular_price: "500000",
				sale_price: "500000",
			}).success,
			false,
		);
		assert.equal(
			updateProductSchema.safeParse({
				regular_price: "",
				sale_price: "500000",
			}).success,
			false,
		);
	});

	it("allows partial quick-edit updates without injecting create defaults", () => {
		const res = updateProductSchema.safeParse({
			stock_status: "outofstock",
		});
		assert.equal(res.success, true);
		if (res.success) {
			assert.equal(res.data.stock_status, "outofstock");
			assert.equal(res.data.type, undefined);
			assert.equal(res.data.status, undefined);
			assert.equal(res.data.featured, undefined);
			assert.equal(res.data.sync_variations, undefined);
			assert.equal("featured" in res.data, false);
			assert.equal("sync_variations" in res.data, false);
		}
	});

	it("normalizes Persian digits in order post_tracking_code and validates status", () => {
		const ok = updateOrderSchema.safeParse({
			status: "completed",
			post_tracking_code: "۱۲۳۴۵۶۷۸۹۰۱۲۳۴۵۶۷۸۹۰۱۲۳۴",
		});
		assert.equal(ok.success, true);
		if (ok.success) {
			assert.equal(ok.data.post_tracking_code, "123456789012345678901234");
		}

		const trackingOnly = updateOrderSchema.safeParse({
			post_tracking_code: "۹۸۷۶۵۴۳۲۱۰",
		});
		assert.equal(trackingOnly.success, true);
		if (trackingOnly.success) {
			assert.equal(trackingOnly.data.post_tracking_code, "9876543210");
			assert.equal("status" in trackingOnly.data, false);
		}

		const badStatus = updateOrderSchema.safeParse({
			status: "invalid-status",
		});
		assert.equal(badStatus.success, false);
	});

	it("validates listProductsQuerySchema and listOrdersQuerySchema strictly", () => {
		const defaultProducts = listProductsQuerySchema.safeParse({});
		assert.equal(defaultProducts.success, true);
		if (defaultProducts.success) {
			assert.equal(defaultProducts.data.page, 1);
			assert.equal(defaultProducts.data.per_page, 20);
		}

		const validProducts = listProductsQuerySchema.safeParse({
			page: "۲",
			per_page: "30",
			status: "draft",
			stock_status: "outofstock",
			type: "variable",
			search: " کالسکه ",
		});
		assert.equal(validProducts.success, true);
		if (validProducts.success) {
			assert.equal(validProducts.data.page, 2);
			assert.equal(validProducts.data.per_page, 30);
			assert.equal(validProducts.data.search, "کالسکه");
		}

		// Rejects trashed/auto-draft status, array params, and out-of-range pagination
		assert.equal(listProductsQuerySchema.safeParse({ status: "trash" }).success, false);
		assert.equal(listProductsQuerySchema.safeParse({ status: "auto-draft" }).success, false);
		assert.equal(listProductsQuerySchema.safeParse({ page: ["1", "2"] }).success, false);
		assert.equal(listProductsQuerySchema.safeParse({ per_page: "100" }).success, false);
		assert.equal(listProductsQuerySchema.safeParse({ stock_status: "invalid" }).success, false);

		const validOrders = listOrdersQuerySchema.safeParse({
			page: "3",
			status: "processing",
			search: "TPX-12345678",
		});
		assert.equal(validOrders.success, true);
		assert.equal(listOrdersQuerySchema.safeParse({ status: "trash" }).success, false);
		assert.equal(listOrdersQuerySchema.safeParse({ page: ["1", "2"] }).success, false);
	});
});

describe("cacheInvalidation key matching", () => {
	it("matches real Nitro escaped cachedEventHandler keys for catalog endpoints", () => {
		// Actual Nitro escapeKey(url) format: String(key).replace(/\W/g, "")
		assert.equal(isCatalogCacheKey("nitro:handlers:_:apiproductsfirst21orderbyDESC.json"), true);
		assert.equal(isCatalogCacheKey("nitro:handlers:_:apiproducts.json"), true);
		assert.equal(isCatalogCacheKey("nitro:handlers:_:apiproductskuSH101.json"), true);
		assert.equal(isCatalogCacheKey("nitro:handlers:_:apiproduct.a1b2c3.json"), true);
		assert.equal(isCatalogCacheKey("nitro:handlers:_:categories.json"), true);
		assert.equal(isCatalogCacheKey("nitro:handlers:_:apicategories.a1b2c3.json"), true);
		assert.equal(isCatalogCacheKey("nitro:handlers:_:apisearchsearchD8A8D8B1.json"), true);
		assert.equal(isCatalogCacheKey("nitro:handlers:_:products.json"), true);
		// With optional cache: prefix
		assert.equal(isCatalogCacheKey("cache:nitro:handlers:_:apiproductskuSH101.json"), true);
		// Raw URL keys (fallback)
		assert.equal(isCatalogCacheKey("nitro:handlers:_:/api/products?first=21.json"), true);
	});

	it("matches Nitro SSR routeRules SWR keys for catalog pages", () => {
		assert.equal(isCatalogCacheKey("nitro:routes:_:index.a1b2c3.json"), true);
		assert.equal(isCatalogCacheKey("nitro:routes:_:en.a1b2c3.json"), true);
		assert.equal(isCatalogCacheKey("nitro:routes:_:shop.a1b2c3.json"), true);
		assert.equal(isCatalogCacheKey("nitro:routes:_:enshop.a1b2c3.json"), true);
		assert.equal(isCatalogCacheKey("nitro:routes:_:productSKU123slug.a1b2c3.json"), true);
		assert.equal(isCatalogCacheKey("nitro:routes:_:enproductSKU123.a1b2c3.json"), true);
		assert.equal(isCatalogCacheKey("nitro:routes:_:products.a1b2c3.json"), true);
		assert.equal(isCatalogCacheKey("nitro:routes:_:categories.a1b2c3.json"), true);
		assert.equal(isCatalogCacheKey("nitro:routes:_:encategories.a1b2c3.json"), true);
	});

	it("ignores admin revoked sessions, i18n, cart, orders, and non-catalog routes", () => {
		assert.equal(isCatalogCacheKey("admin:revoked:550e8400-e29b-41d4-a716-446655440000"), false);
		assert.equal(isCatalogCacheKey("nitro:handlers:i18n:fa-abc123.json"), false);
		assert.equal(isCatalogCacheKey("nitro:handlers:_:apicart.json"), false);
		assert.equal(isCatalogCacheKey("nitro:handlers:_:apiadminproducts.json"), false);
		assert.equal(isCatalogCacheKey("nitro:handlers:_:orders:123.json"), false);
		assert.equal(isCatalogCacheKey("nitro:routes:_:admin.a1b2c3.json"), false);
		assert.equal(isCatalogCacheKey("nitro:routes:_:enadmin.a1b2c3.json"), false);
		assert.equal(isCatalogCacheKey("nitro:routes:_:cart.a1b2c3.json"), false);
		assert.equal(isCatalogCacheKey("nitro:routes:_:encart.a1b2c3.json"), false);
		assert.equal(isCatalogCacheKey("nitro:routes:_:tracking.a1b2c3.json"), false);
	});
});

describe("adminOrderStatus single source of truth", () => {
	it("resolves known statuses (with or without wc- prefix) and falls back safely", () => {
		assert.equal(getOrderStatusInfo("processing").label, "در حال آماده‌سازی");
		assert.equal(getOrderStatusInfo("wc-completed").label, "تکمیل / تحویل شده");
		assert.equal(getOrderStatusInfo("custom-status").label, "custom-status");
		assert.equal(getOrderStatusInfo("").label, "نامشخص");
		assert.equal(ADMIN_ORDER_STATUS_TABS[0].key, "any");
		assert.equal(ADMIN_ORDER_STATUS_TABS.length, ADMIN_ORDER_STATUS_OPTIONS.length + 1);
	});
});

describe("adminVariations attribute and stock state helpers", () => {
	it("clears stale slug when renaming custom attributes but preserves pa_ taxonomy slugs", () => {
		assert.deepEqual(buildAttributeNamePatch("size", "color"), { name: "color", slug: "" });
		assert.deepEqual(buildAttributeNamePatch("سایز", "رنگ"), { name: "رنگ", slug: "" });
		assert.deepEqual(buildAttributeNamePatch("pa_color", "رنگ جدید"), { name: "رنگ جدید" });
	});

	it("syncs manageStock and stockStatus on stock quantity input and sanitizes non-numeric/negative input", () => {
		assert.deepEqual(buildVariationStockQuantityPatch("۵"), {
			manageStock: true,
			stockQuantity: "5",
			stockStatus: "instock",
		});
		assert.deepEqual(buildVariationStockQuantityPatch("12abc"), {
			manageStock: true,
			stockQuantity: "12",
			stockStatus: "instock",
		});
		assert.deepEqual(buildVariationStockQuantityPatch("0"), {
			manageStock: true,
			stockQuantity: "0",
			stockStatus: "outofstock",
		});
		assert.deepEqual(buildVariationStockQuantityPatch("abc"), {
			manageStock: false,
			stockQuantity: "",
		});
		assert.deepEqual(buildVariationStockQuantityPatch(""), {
			manageStock: false,
			stockQuantity: "",
		});
		assert.deepEqual(buildVariationStockQuantityPatch("-5"), {
			manageStock: false,
			stockQuantity: "",
		});
	});

	it("matches Persian global taxonomy slugs (pa_%d8%b1%d9%86%da%af vs pa_رنگ) and cleans removed attribute keys", () => {
		assert.equal(
			normalizeVariationAttributeKey("pa_%d8%b1%d9%86%da%af"),
			normalizeVariationAttributeKey("pa_رنگ"),
		);
		const rawSig = buildVariationComboSignature({
			"pa_%d8%b1%d9%86%da%af": "آبی",
			سایز: "M",
		});
		const decodedSig = buildVariationComboSignature({
			سایز: "M",
			pa_رنگ: "آبی",
		});
		assert.equal(rawSig, decodedSig);

		const cleaned = removeVariationAttributeKey(
			[{ id: 1, attributes: { "pa_%d8%b1%d9%86%da%af": "آبی", سایز: "M" } }],
			"pa_رنگ",
		);
		assert.deepEqual(cleaned, [{ id: 1, attributes: { سایز: "M" } }]);
	});

	it("disables manageStock when manually toggling conflicting stockStatus", () => {
		assert.deepEqual(
			buildVariationStockStatusPatch(
				{ manageStock: true, stockQuantity: "3", stockStatus: "instock" },
				"outofstock",
			),
			{ stockStatus: "outofstock", manageStock: false, stockQuantity: "" },
		);
		assert.deepEqual(
			buildVariationStockStatusPatch(
				{ manageStock: true, stockQuantity: "0", stockStatus: "outofstock" },
				"instock",
			),
			{ stockStatus: "instock", manageStock: false, stockQuantity: "" },
		);
		assert.deepEqual(
			buildVariationStockStatusPatch(
				{ manageStock: true, stockQuantity: "0", stockStatus: "outofstock" },
				"onbackorder",
			),
			{ stockStatus: "onbackorder", manageStock: false, stockQuantity: "" },
		);
		assert.deepEqual(
			buildVariationStockStatusPatch(
				{ manageStock: true, stockQuantity: "2", stockStatus: "instock" },
				"instock",
			),
			{ stockStatus: "instock" },
		);
	});

	it("renames custom variation attribute keys in place and ignores empty or unchanged keys", () => {
		const initial = [
			{ id: 10, attributes: { سایز: "S", pa_color: "آبی" } },
			{ id: 11, attributes: { سایز: "M", pa_color: "قرمز" } },
		];

		const renamed = renameVariationAttributeKey(initial, "سایز", "سایز کفش");
		assert.deepEqual(renamed, [
			{ id: 10, attributes: { "سایز کفش": "S", pa_color: "آبی" } },
			{ id: 11, attributes: { "سایز کفش": "M", pa_color: "قرمز" } },
		]);
		// Original objects remain immutable
		assert.deepEqual(initial[0].attributes, { سایز: "S", pa_color: "آبی" });

		// No-op when oldKey/newKey are empty, equal, or absent
		assert.equal(renameVariationAttributeKey(initial, "", "سایز کفش"), initial);
		assert.equal(renameVariationAttributeKey(initial, "سایز", "   "), initial);
		assert.equal(renameVariationAttributeKey(initial, "سایز", "سایز"), initial);
		assert.equal(renameVariationAttributeKey(initial, "مدل", "طرح"), initial);
	});
	it("preserves variation attribute key when clearing custom attribute input before typing a new name", () => {
		let attr = { name: "سایز", slug: "" };
		let variations = [
			{ id: 10, attributes: { سایز: "S", pa_color: "آبی" } },
			{ id: 11, attributes: { سایز: "M", pa_color: "قرمز" } },
		];

		// Step 1: user clears the input to ""
		const clearPatch = buildAttributeNamePatch(attr.slug, "", attr.name);
		assert.deepEqual(clearPatch, { name: "", slug: "سایز" });
		const oldKeyAfterClear = attr.slug.trim() || attr.name.trim();
		variations = renameVariationAttributeKey(variations, oldKeyAfterClear, "");
		attr = { ...attr, ...clearPatch };
		assert.deepEqual(variations[0].attributes, { سایز: "S", pa_color: "آبی" });

		// Step 2: user types the new attribute name "مدل"
		const retypePatch = buildAttributeNamePatch(attr.slug, "مدل", attr.name);
		assert.deepEqual(retypePatch, { name: "مدل", slug: "" });
		const oldKeyOnRetype = attr.slug.trim() || attr.name.trim();
		variations = renameVariationAttributeKey(variations, oldKeyOnRetype, "مدل");
		attr = { ...attr, ...retypePatch };

		assert.deepEqual(attr, { name: "مدل", slug: "" });
		assert.deepEqual(variations, [
			{ id: 10, attributes: { مدل: "S", pa_color: "آبی" } },
			{ id: 11, attributes: { مدل: "M", pa_color: "قرمز" } },
		]);
	});
});

describe("storefront i18n product keys and Jalali formatting", () => {
	it("defines product.out_of_stock in both fa-IR and en-GB locales", () => {
		const fa = JSON.parse(fs.readFileSync(new URL("../i18n/locales/fa-IR.json", import.meta.url), "utf8"));
		const en = JSON.parse(fs.readFileSync(new URL("../i18n/locales/en-GB.json", import.meta.url), "utf8"));
		assert.equal(fa.product.out_of_stock, "ناموجود");
		assert.equal(en.product.out_of_stock, "Out of Stock");
	});

	it("formats Jalali dates deterministically in Asia/Tehran timezone across midnight boundary", () => {
		// 2026-12-26T22:00:00Z is 2026-12-27T01:30:00+03:30 (6 Dey 1405 in Tehran, vs 5 Dey in UTC)
		const tehranExpected = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
			year: "numeric",
			month: "long",
			day: "numeric",
			timeZone: "Asia/Tehran",
		}).format(new Date("2026-12-26T22:00:00Z"));
		assert.equal(formatJalaliDate("2026-12-26T22:00:00Z"), tehranExpected);
		assert.equal(formatJalaliDate("2026-12-27T01:30:00+03:30"), tehranExpected);
	});
});

describe("adminQuery list URL synchronization helpers", () => {
	it("parses page and string query parameters safely", () => {
		assert.equal(parseQueryPage("3"), 3);
		assert.equal(parseQueryPage(["2", "5"]), 2);
		assert.equal(parseQueryPage("0"), 1);
		assert.equal(parseQueryPage("-4"), 1);
		assert.equal(parseQueryPage("abc"), 1);
		assert.equal(parseQueryPage(undefined), 1);

		assert.equal(parseQueryString("processing", "any"), "processing");
		assert.equal(parseQueryString(["draft", "publish"], "any"), "draft");
		assert.equal(parseQueryString("", "any"), "any");
		assert.equal(parseQueryString(undefined, "any"), "any");
	});

	it("builds clean URL query objects omitting defaults and including page > 1", () => {
		const defaults = { search: "", category: "", status: "any", stock_status: "" };
		assert.deepEqual(
			buildAdminListQuery({ search: "", category: "", status: "any", stock_status: "" }, defaults, 1),
			{},
		);
		assert.deepEqual(
			buildAdminListQuery(
				{ search: "کالسکه", category: "stroller", status: "draft", stock_status: "instock" },
				defaults,
				2,
			),
			{
				search: "کالسکه",
				category: "stroller",
				status: "draft",
				stock_status: "instock",
				page: "2",
			},
		);
		assert.deepEqual(
			buildAdminListQuery({ search: "", category: "", status: "any", stock_status: "" }, defaults, 3),
			{ page: "3" },
		);
	});
});
