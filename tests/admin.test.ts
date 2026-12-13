import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
	formatToman,
	getTomanToStoreFactor,
	storePriceToFormattedToman,
	storePriceToTomanNumber,
	tomanInputToStorePrice,
} from "../shared/utils/adminCurrency.ts";
import {
	deriveSigningKey,
	isSameOriginRequest,
	resolveWpAdminSecret,
	signAdminToken,
	verifyAdminToken,
} from "../server/utils/adminToken.ts";
import type { AdminSessionPayload, AdminUser } from "../shared/types/admin.ts";
import {
	adminLoginSchema,
	createProductSchema,
	updateOrderSchema,
	updateProductSchema,
} from "../server/utils/adminSchemas.ts";
import { isCatalogCacheKey } from "../server/utils/cacheInvalidation.ts";
import {
	ADMIN_ORDER_STATUS_OPTIONS,
	ADMIN_ORDER_STATUS_TABS,
	getOrderStatusInfo,
} from "../shared/utils/adminOrderStatus.ts";
import {
	buildAttributeNamePatch,
	buildVariationStockQuantityPatch,
	buildVariationStockStatusPatch,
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

	it("handles empty and invalid values safely", () => {
		assert.equal(storePriceToTomanNumber(null, "IRR"), null);
		assert.equal(storePriceToTomanNumber("", "IRR"), null);
		assert.equal(storePriceToFormattedToman("", "IRR"), "—");
		assert.equal(tomanInputToStorePrice("", "IRR"), "");
		assert.equal(formatToman(0), "۰");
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

	it("derives key from dedicated secret or falls back to checkout secret", () => {
		const dedicated = deriveSigningKey("0123456789abcdef", "fedcba9876543210");
		const fallback = deriveSigningKey("", "fedcba9876543210");
		assert.ok(Buffer.isBuffer(dedicated) && dedicated.length === 32);
		assert.ok(Buffer.isBuffer(fallback) && fallback.length === 32);
		assert.notDeepEqual(dedicated, fallback);
		assert.throws(() => deriveSigningKey("short", "tiny"));
	});

	it("verifies valid tokens and rejects expired or tampered tokens", () => {
		const key = deriveSigningKey("super-secret-admin-key-123456", "");
		const now = 1_700_000_000;
		const token = signAdminToken(testUser, key, now);

		const decoded: AdminSessionPayload | null = verifyAdminToken(token, key, now + 60);
		assert.ok(decoded);
		assert.equal(decoded.id, 1);
		assert.equal(decoded.username, "admin");
		assert.equal(typeof decoded.jti, "string");
		assert.ok(decoded.jti.length >= 16);

		// Different tokens get distinct jti values
		const token2 = signAdminToken(testUser, key, now);
		const decoded2 = verifyAdminToken(token2, key, now + 60);
		assert.ok(decoded2);
		assert.notEqual(decoded.jti, decoded2.jti);

		// Expired after 24 hours
		assert.equal(verifyAdminToken(token, key, now + 60 * 60 * 24 + 1), null);

		// Tampered signature
		const [payloadPart, sigPart] = token.split(".");
		const tamperedSig = `${payloadPart}.${sigPart.slice(0, -2)}aa`;
		assert.equal(verifyAdminToken(tamperedSig, key, now + 10), null);

		// Tampered payload
		const fakePayload = Buffer.from(
			JSON.stringify({ ...testUser, id: 99, exp: now + 9999, jti: "fake-jti" }),
		).toString("base64url");
		assert.equal(verifyAdminToken(`${fakePayload}.${sigPart}`, key, now + 10), null);

		// Wrong key
		const otherKey = deriveSigningKey("another-secret-admin-key-987654", "");
		assert.equal(verifyAdminToken(token, otherKey, now + 10), null);
	});

	it("accepts shop_manager role and rejects tokens without administrator/shop_manager roles", () => {
		const key = deriveSigningKey("super-secret-admin-key-123456", "");
		const now = 1_700_000_000;

		const managerToken = signAdminToken({ ...testUser, roles: ["shop_manager"] }, key, now);
		assert.ok(verifyAdminToken(managerToken, key, now + 10));

		const customerToken = signAdminToken({ ...testUser, roles: ["customer"] }, key, now);
		assert.equal(verifyAdminToken(customerToken, key, now + 10), null);

		const subscriberToken = signAdminToken({ ...testUser, roles: ["subscriber"] }, key, now);
		assert.equal(verifyAdminToken(subscriberToken, key, now + 10), null);

		const emptyRolesToken = signAdminToken({ ...testUser, roles: [] }, key, now);
		assert.equal(verifyAdminToken(emptyRolesToken, key, now + 10), null);
	});

	it("resolves WP admin shared secret with headlessAdminSecret taking precedence", () => {
		assert.equal(
			resolveWpAdminSecret("dedicated-admin-secret", "checkout-secret"),
			"dedicated-admin-secret",
		);
		assert.equal(resolveWpAdminSecret("", "checkout-secret"), "checkout-secret");
		assert.equal(resolveWpAdminSecret("   ", "checkout-secret"), "checkout-secret");
		assert.equal(resolveWpAdminSecret("", ""), "");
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

	it("syncs manageStock and stockStatus on stock quantity input", () => {
		assert.deepEqual(buildVariationStockQuantityPatch("۵"), {
			manageStock: true,
			stockQuantity: "۵",
			stockStatus: "instock",
		});
		assert.deepEqual(buildVariationStockQuantityPatch("0"), {
			manageStock: true,
			stockQuantity: "0",
			stockStatus: "outofstock",
		});
		assert.deepEqual(buildVariationStockQuantityPatch(""), {
			manageStock: false,
			stockQuantity: "",
		});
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

describe("storefront i18n product keys", () => {
	it("defines product.out_of_stock in both fa-IR and en-GB locales", () => {
		const fa = JSON.parse(fs.readFileSync(new URL("../i18n/locales/fa-IR.json", import.meta.url), "utf8"));
		const en = JSON.parse(fs.readFileSync(new URL("../i18n/locales/en-GB.json", import.meta.url), "utf8"));
		assert.equal(fa.product.out_of_stock, "ناموجود");
		assert.equal(en.product.out_of_stock, "Out of Stock");
	});
});
