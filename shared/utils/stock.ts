// Show remaining stock to storefront customers whenever quantity is strictly less than 10
export const LOW_STOCK_THRESHOLD = 10;

export type NormalizedStockStatus = "IN_STOCK" | "OUT_OF_STOCK" | "ON_BACKORDER";

export interface StockCandidate {
	stockStatus?: string | null;
	stockQuantity?: number | null;
	variations?: {
		nodes?: Array<{
			stockStatus?: string | null;
			stockQuantity?: number | null;
		}>;
	} | null;
}

export interface StorefrontStockInfo {
	status: NormalizedStockStatus;
	quantity: number | null;
	isOutOfStock: boolean;
	isLowStock: boolean;
	isManaged: boolean;
}

export interface CartItemStockState {
	maxStock: number | null;
	isOutOfStock: boolean;
	exceedsStock: boolean;
	isLowStock: boolean;
	remainingToAdd: number | null;
}

export interface AdminProductStockSummary {
	tone: "outofstock" | "lowstock" | "instock";
	quantity: number | null;
	isManaged: boolean;
	label: string;
}

export function normalizeStoreStockStatus(
	status: string | null | undefined,
): NormalizedStockStatus {
	const raw = String(status || "")
		.trim()
		.toUpperCase()
		.replace(/[\s-]+/g, "_");
	if (raw === "OUT_OF_STOCK" || raw === "OUTOFSTOCK") {
		return "OUT_OF_STOCK";
	}
	if (raw === "ON_BACKORDER" || raw === "ONBACKORDER") {
		return "ON_BACKORDER";
	}
	return "IN_STOCK";
}

function parseStockQuantity(value: unknown): number | null {
	if (value === null || value === undefined || value === "") {
		return null;
	}
	const num = Number(value);
	if (!Number.isFinite(num)) {
		return null;
	}
	return Math.max(0, Math.floor(num));
}

export function isStockLow(quantity: number | null | undefined): boolean {
	if (quantity === null || quantity === undefined || !Number.isFinite(quantity)) {
		return false;
	}
	const qty = Math.floor(quantity);
	return qty > 0 && qty < LOW_STOCK_THRESHOLD;
}

export function getStorefrontStockInfo(
	item: StockCandidate | null | undefined,
): StorefrontStockInfo {
	if (!item) {
		return {
			status: "OUT_OF_STOCK",
			quantity: 0,
			isOutOfStock: true,
			isLowStock: false,
			isManaged: false,
		};
	}

	const variationNodes = item.variations?.nodes;
	if (Array.isArray(variationNodes) && variationNodes.length > 0) {
		const availableVariations = variationNodes.filter((v) => {
			const vStatus = normalizeStoreStockStatus(v.stockStatus);
			const vQty = parseStockQuantity(v.stockQuantity);
			if (vStatus === "OUT_OF_STOCK") return false;
			if (vQty !== null && vQty <= 0) return false;
			return true;
		});

		if (availableVariations.length === 0) {
			return {
				status: "OUT_OF_STOCK",
				quantity: 0,
				isOutOfStock: true,
				isLowStock: false,
				isManaged: true,
			};
		}

		// If any available variation has untracked/unlimited stock, do not show a low-stock count on the parent card
		const hasUnmanagedVariation = availableVariations.some(
			(v) => parseStockQuantity(v.stockQuantity) === null,
		);
		if (hasUnmanagedVariation) {
			return {
				status: "IN_STOCK",
				quantity: null,
				isOutOfStock: false,
				isLowStock: false,
				isManaged: false,
			};
		}

		const totalQuantity = availableVariations.reduce(
			(sum, v) => sum + (parseStockQuantity(v.stockQuantity) ?? 0),
			0,
		);
		const isOut = totalQuantity <= 0;
		return {
			status: isOut ? "OUT_OF_STOCK" : "IN_STOCK",
			quantity: totalQuantity,
			isOutOfStock: isOut,
			isLowStock: !isOut && isStockLow(totalQuantity),
			isManaged: true,
		};
	}

	const status = normalizeStoreStockStatus(item.stockStatus);
	const qty = parseStockQuantity(item.stockQuantity);
	const isOutOfStock = status === "OUT_OF_STOCK" || (qty !== null && qty <= 0);

	return {
		status: isOutOfStock ? "OUT_OF_STOCK" : status,
		quantity: qty,
		isOutOfStock,
		isLowStock: !isOutOfStock && isStockLow(qty),
		isManaged: qty !== null,
	};
}

export function getRemainingCanAdd(
	stockQuantity: number | null | undefined,
	inCartQuantity: number,
): number | null {
	const qty = parseStockQuantity(stockQuantity);
	if (qty === null) return null;
	const inCart = Math.max(0, Math.floor(Number(inCartQuantity) || 0));
	return Math.max(0, qty - inCart);
}

export function getCartItemStockState(item: {
	quantity?: number;
	product?: { node?: StockCandidate | null } | null;
	variation?: { node?: StockCandidate | null } | null;
}): CartItemStockState {
	const node = item.variation?.node || item.product?.node;
	const info = getStorefrontStockInfo(node);
	const cartQty = Math.max(0, Math.floor(Number(item.quantity) || 0));

	if (info.isOutOfStock) {
		return {
			maxStock: 0,
			isOutOfStock: true,
			exceedsStock: cartQty > 0,
			isLowStock: false,
			remainingToAdd: 0,
		};
	}

	const maxStock = info.quantity;
	const exceedsStock = maxStock !== null && cartQty > maxStock;
	const remainingToAdd = maxStock !== null ? Math.max(0, maxStock - cartQty) : null;

	return {
		maxStock,
		isOutOfStock: false,
		exceedsStock,
		isLowStock: info.isLowStock,
		remainingToAdd,
	};
}

export function getAdminProductStockSummary(
	prod: {
		type?: string;
		stock_status?: string;
		manage_stock?: boolean;
		stock_quantity?: number | null;
		total_stock_quantity?: number | null;
		has_managed_stock?: boolean;
		min_variation_stock?: number | null;
		low_stock_variation_count?: number;
	},
	formatNumber: (value: number) => string,
): AdminProductStockSummary {
	const status = normalizeStoreStockStatus(prod.stock_status);
	const isVariable = prod.type === "variable";

	const isManaged = isVariable
		? Boolean(prod.has_managed_stock || prod.manage_stock)
		: Boolean(prod.manage_stock);

	const rawQty = isVariable
		? prod.total_stock_quantity ?? (prod.manage_stock ? prod.stock_quantity : null)
		: prod.manage_stock
			? prod.stock_quantity
			: null;

	const qty = parseStockQuantity(rawQty);

	if (status === "OUT_OF_STOCK" || (isManaged && qty !== null && qty <= 0)) {
		return {
			tone: "outofstock",
			quantity: 0,
			isManaged,
			label: "ناموجود (۰)",
		};
	}

	const hasLowVariation =
		isVariable &&
		typeof prod.low_stock_variation_count === "number" &&
		prod.low_stock_variation_count > 0;

	if ((qty !== null && isStockLow(qty)) || hasLowVariation) {
		const countText = qty !== null ? ` (${formatNumber(qty)} عدد)` : "";
		return {
			tone: "lowstock",
			quantity: qty,
			isManaged,
			label: `کم‌موجود${countText}`,
		};
	}

	if (isManaged && qty !== null) {
		return {
			tone: "instock",
			quantity: qty,
			isManaged: true,
			label: `موجود (${formatNumber(qty)} عدد)`,
		};
	}

	return {
		tone: "instock",
		quantity: null,
		isManaged: false,
		label: "موجود",
	};
}
