import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
	formatToman,
	getTomanToStoreFactor,
	storePriceToFormattedToman,
	storePriceToTomanNumber,
	tomanInputToStorePrice,
} from "../shared/utils/adminCurrency.ts";
import {
	deriveSigningKey,
	signAdminToken,
	verifyAdminToken,
} from "../server/utils/adminToken.ts";
import type { AdminUser } from "../shared/types/admin.ts";
import {
	adminLoginSchema,
	createProductSchema,
	updateOrderSchema,
	updateProductSchema,
} from "../server/utils/adminSchemas.ts";
import { isCatalogCacheKey } from "../server/utils/cacheInvalidation.ts";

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

		const decoded = verifyAdminToken(token, key, now + 60);
		assert.ok(decoded);
		assert.equal(decoded.id, 1);
		assert.equal(decoded.username, "admin");

		// Expired after 24 hours
		assert.equal(verifyAdminToken(token, key, now + 60 * 60 * 24 + 1), null);

		// Tampered signature
		const [payloadPart, sigPart] = token.split(".");
		const tamperedSig = `${payloadPart}.${sigPart.slice(0, -2)}aa`;
		assert.equal(verifyAdminToken(tamperedSig, key, now + 10), null);

		// Tampered payload
		const fakePayload = Buffer.from(
			JSON.stringify({ ...testUser, id: 99, exp: now + 9999 }),
		).toString("base64url");
		assert.equal(verifyAdminToken(`${fakePayload}.${sigPart}`, key, now + 10), null);

		// Wrong key
		const otherKey = deriveSigningKey("another-secret-admin-key-987654", "");
		assert.equal(verifyAdminToken(token, otherKey, now + 10), null);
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
			type: "simple",
			regular_price: "۱۲۵۰۰۰۰",
			sale_price: "۹۹۰۰۰۰",
			stock_quantity: "۱۲",
		});
		assert.equal(res.success, true);
		if (res.success) {
			assert.equal(res.data.regular_price, "1250000");
			assert.equal(res.data.sale_price, "990000");
			assert.equal(res.data.stock_quantity, 12);
		}
	});

	it("allows partial quick-edit updates", () => {
		const res = updateProductSchema.safeParse({
			status: "draft",
			stock_status: "outofstock",
		});
		assert.equal(res.success, true);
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

		const badStatus = updateOrderSchema.safeParse({
			status: "invalid-status",
		});
		assert.equal(badStatus.success, false);
	});
});

describe("cacheInvalidation key matching", () => {
	it("matches storefront catalog cache keys and ignores unrelated keys", () => {
		assert.equal(isCatalogCacheKey("nitro:handlers:_:products:abc123.json"), true);
		assert.equal(isCatalogCacheKey("nitro:handlers:_:product:sku123.json"), true);
		assert.equal(isCatalogCacheKey("nitro:handlers:_:categories:categories.json"), true);
		assert.equal(isCatalogCacheKey("nitro:handlers:_:search:q.json"), true);
		assert.equal(isCatalogCacheKey("nitro:handlers:_:orders:123.json"), false);
	});
});
