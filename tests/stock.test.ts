import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
	LOW_STOCK_THRESHOLD,
	getAdminProductStockSummary,
	getCartItemStockState,
	getRemainingCanAdd,
	getStorefrontStockInfo,
	isStockLow,
	normalizeStoreStockStatus,
} from "../shared/utils/stock.ts";
import { listProductsQuerySchema } from "../server/utils/adminSchemas.ts";

describe("Storefront low-stock threshold (< 10) and status helpers", () => {
	it("treats strictly 1..9 as low stock and 0 or >= 10 as not low stock", () => {
		assert.equal(LOW_STOCK_THRESHOLD, 10);
		assert.equal(isStockLow(0), false);
		assert.equal(isStockLow(1), true);
		assert.equal(isStockLow(5), true);
		assert.equal(isStockLow(9), true);
		assert.equal(isStockLow(10), false);
		assert.equal(isStockLow(25), false);
		assert.equal(isStockLow(null), false);
		assert.equal(isStockLow(undefined), false);
	});

	it("normalizes both GraphQL and WooCommerce REST stock statuses", () => {
		assert.equal(normalizeStoreStockStatus("IN_STOCK"), "IN_STOCK");
		assert.equal(normalizeStoreStockStatus("instock"), "IN_STOCK");
		assert.equal(normalizeStoreStockStatus("OUT_OF_STOCK"), "OUT_OF_STOCK");
		assert.equal(normalizeStoreStockStatus("outofstock"), "OUT_OF_STOCK");
		assert.equal(normalizeStoreStockStatus("ON_BACKORDER"), "ON_BACKORDER");
		assert.equal(normalizeStoreStockStatus("onbackorder"), "ON_BACKORDER");
	});

	it("resolves simple product stock info accurately", () => {
		assert.deepEqual(
			getStorefrontStockInfo({ stockStatus: "IN_STOCK", stockQuantity: 9 }),
			{
				status: "IN_STOCK",
				quantity: 9,
				isOutOfStock: false,
				isLowStock: true,
				isManaged: true,
			},
		);

		assert.deepEqual(
			getStorefrontStockInfo({ stockStatus: "IN_STOCK", stockQuantity: 10 }),
			{
				status: "IN_STOCK",
				quantity: 10,
				isOutOfStock: false,
				isLowStock: false,
				isManaged: true,
			},
		);

		// Quantity 0 must mark out of stock even if status string lags behind
		assert.deepEqual(
			getStorefrontStockInfo({ stockStatus: "IN_STOCK", stockQuantity: 0 }),
			{
				status: "OUT_OF_STOCK",
				quantity: 0,
				isOutOfStock: true,
				isLowStock: false,
				isManaged: true,
			},
		);

		// Unmanaged in-stock product should not show low-stock warning
		assert.deepEqual(
			getStorefrontStockInfo({ stockStatus: "IN_STOCK", stockQuantity: null }),
			{
				status: "IN_STOCK",
				quantity: null,
				isOutOfStock: false,
				isLowStock: false,
				isManaged: false,
			},
		);
	});

	it("aggregates variable product stock across variations", () => {
		const lowVar = getStorefrontStockInfo({
			stockStatus: "IN_STOCK",
			variations: {
				nodes: [
					{ stockStatus: "IN_STOCK", stockQuantity: 3 },
					{ stockStatus: "IN_STOCK", stockQuantity: 4 },
					{ stockStatus: "OUT_OF_STOCK", stockQuantity: 0 },
				],
			},
		});
		assert.equal(lowVar.isOutOfStock, false);
		assert.equal(lowVar.isLowStock, true);
		assert.equal(lowVar.quantity, 7);

		const sufficientVar = getStorefrontStockInfo({
			stockStatus: "IN_STOCK",
			variations: {
				nodes: [
					{ stockStatus: "IN_STOCK", stockQuantity: 6 },
					{ stockStatus: "IN_STOCK", stockQuantity: 4 },
				],
			},
		});
		assert.equal(sufficientVar.isOutOfStock, false);
		assert.equal(sufficientVar.isLowStock, false);
		assert.equal(sufficientVar.quantity, 10);

		const allOos = getStorefrontStockInfo({
			stockStatus: "IN_STOCK",
			variations: {
				nodes: [
					{ stockStatus: "OUT_OF_STOCK", stockQuantity: 0 },
					{ stockStatus: "IN_STOCK", stockQuantity: 0 },
				],
			},
		});
		assert.equal(allOos.isOutOfStock, true);
		assert.equal(allOos.quantity, 0);

		const mixedUnmanaged = getStorefrontStockInfo({
			stockStatus: "IN_STOCK",
			variations: {
				nodes: [
					{ stockStatus: "IN_STOCK", stockQuantity: 2 },
					{ stockStatus: "IN_STOCK", stockQuantity: null },
				],
			},
		});
		assert.equal(mixedUnmanaged.isOutOfStock, false);
		assert.equal(mixedUnmanaged.isLowStock, false);
		assert.equal(mixedUnmanaged.quantity, null);
	});
});

describe("Cart stock protection helpers", () => {
	it("computes remaining quantity a shopper can add to cart", () => {
		assert.equal(getRemainingCanAdd(5, 2), 3);
		assert.equal(getRemainingCanAdd(5, 5), 0);
		assert.equal(getRemainingCanAdd(5, 8), 0);
		assert.equal(getRemainingCanAdd(0, 0), 0);
		assert.equal(getRemainingCanAdd(null, 3), null);
	});

	it("flags out-of-stock, over-stock, and low-stock items in cart", () => {
		assert.deepEqual(
			getCartItemStockState({
				quantity: 2,
				product: { node: { stockStatus: "IN_STOCK", stockQuantity: 6 } },
			}),
			{
				maxStock: 6,
				isOutOfStock: false,
				exceedsStock: false,
				isLowStock: true,
				remainingToAdd: 4,
			},
		);

		// Cart has 4, but inventory dropped to 2
		assert.deepEqual(
			getCartItemStockState({
				quantity: 4,
				variation: { node: { stockStatus: "IN_STOCK", stockQuantity: 2 } },
				product: { node: { stockStatus: "IN_STOCK", stockQuantity: 50 } },
			}),
			{
				maxStock: 2,
				isOutOfStock: false,
				exceedsStock: true,
				isLowStock: true,
				remainingToAdd: 0,
			},
		);

		// Inventory dropped to 0 while item was sitting in cart
		assert.deepEqual(
			getCartItemStockState({
				quantity: 1,
				product: { node: { stockStatus: "OUT_OF_STOCK", stockQuantity: 0 } },
			}),
			{
				maxStock: 0,
				isOutOfStock: true,
				exceedsStock: true,
				isLowStock: false,
				remainingToAdd: 0,
			},
		);
	});
});

describe("Admin inventory summary & filter schema", () => {
	const fmt = (n: number) => String(n);

	it("formats simple and variable product stock summaries accurately", () => {
		assert.deepEqual(
			getAdminProductStockSummary(
				{ type: "simple", stock_status: "outofstock", manage_stock: true, stock_quantity: 0 },
				fmt,
			),
			{ tone: "outofstock", quantity: 0, isManaged: true, label: "ناموجود (۰)" },
		);

		assert.deepEqual(
			getAdminProductStockSummary(
				{ type: "simple", stock_status: "instock", manage_stock: true, stock_quantity: 4 },
				fmt,
			),
			{ tone: "lowstock", quantity: 4, isManaged: true, label: "کم‌موجود (4 عدد)" },
		);

		assert.deepEqual(
			getAdminProductStockSummary(
				{ type: "simple", stock_status: "instock", manage_stock: true, stock_quantity: 15 },
				fmt,
			),
			{ tone: "instock", quantity: 15, isManaged: true, label: "موجود (15 عدد)" },
		);

		// Variable product with total 20 but 1 variation < 10 gets amber lowstock attention
		assert.deepEqual(
			getAdminProductStockSummary(
				{
					type: "variable",
					stock_status: "instock",
					manage_stock: false,
					stock_quantity: null,
					has_managed_stock: true,
					total_stock_quantity: 20,
					low_stock_variation_count: 1,
				},
				fmt,
			),
			{ tone: "lowstock", quantity: 20, isManaged: true, label: "کم‌موجود (20 عدد)" },
		);

		// Variable product with healthy total stock
		assert.deepEqual(
			getAdminProductStockSummary(
				{
					type: "variable",
					stock_status: "instock",
					manage_stock: false,
					stock_quantity: null,
					has_managed_stock: true,
					total_stock_quantity: 35,
					low_stock_variation_count: 0,
				},
				fmt,
			),
			{ tone: "instock", quantity: 35, isManaged: true, label: "موجود (35 عدد)" },
		);
	});

	it("accepts stock_status=lowstock in listProductsQuerySchema", () => {
		const parsed = listProductsQuerySchema.safeParse({ stock_status: "lowstock" });
		assert.equal(parsed.success, true);
		if (parsed.success) {
			assert.equal(parsed.data.stock_status, "lowstock");
		}
	});
});

describe("Locales & WordPress stock safeguard static checks", () => {
	it("defines all low-stock and stock-guard i18n keys in fa-IR and en-GB", () => {
		const fa = JSON.parse(fs.readFileSync("i18n/locales/fa-IR.json", "utf8"));
		const en = JSON.parse(fs.readFileSync("i18n/locales/en-GB.json", "utf8"));

		for (const key of [
			"out_of_stock",
			"out_of_stock_notice",
			"low_stock_badge",
			"low_stock_detail",
			"max_in_cart",
			"variation_left",
		]) {
			assert.ok(fa.product[key], `Missing fa-IR product.${key}`);
			assert.ok(en.product[key], `Missing en-GB product.${key}`);
		}

		for (const key of [
			"item_out_of_stock",
			"item_exceeds_stock",
			"stock_issue_checkout_blocked",
		]) {
			assert.ok(fa.cart[key], `Missing fa-IR cart.${key}`);
			assert.ok(en.cart[key], `Missing en-GB cart.${key}`);
		}
	});

	it("verifies WordPress checkout stock validation and admin lowstock queries", () => {
		const checkoutPhp = fs.readFileSync("wordpress/headless-checkout-api.php", "utf8");
		assert.match(checkoutPhp, /'code'\s*=>\s*'out_of_stock'/);
		assert.match(checkoutPhp, /'code'\s*=>\s*'insufficient_stock'/);
		assert.match(checkoutPhp, /wc_maybe_reduce_stock_levels/);

		const adminPhp = fs.readFileSync("wordpress/headless-admin-api.php", "utf8");
		assert.match(adminPhp, /\$stock_status === 'lowstock'/);
		assert.match(adminPhp, /'total_stock_quantity'/);
		assert.match(adminPhp, /'lowStockCount'/);
	});
});
