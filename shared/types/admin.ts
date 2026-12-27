export interface AdminUser {
	id: number;
	username: string;
	displayName: string;
	email: string;
	roles: string[];
}

export interface AdminSessionPayload extends AdminUser {
	sessionSig: string;
	exp: number;
	jti: string;
}

export interface AdminImage {
	id: number;
	url: string;
}

export interface AdminCategory {
	id: number;
	name: string;
	slug: string;
	parent: number;
	count: number;
}

export interface AdminAttributeOption {
	id: number;
	name: string;
	slug: string;
}

export interface AdminGlobalAttribute {
	id: number;
	name: string;
	slug: string;
	options: AdminAttributeOption[];
}

export interface AdminOrderStatusOption {
	slug: string;
	label: string;
}

export interface AdminMetaResponse {
	currency: string;
	categories: AdminCategory[];
	attributes: AdminGlobalAttribute[];
	order_statuses: AdminOrderStatusOption[];
}

export interface AdminProductAttribute {
	name: string;
	slug: string;
	options: string[];
}

export interface AdminProductVariation {
	id?: number;
	sku: string;
	regular_price: string;
	sale_price: string;
	price?: string;
	manage_stock: boolean;
	stock_quantity: number | null;
	stock_status: "instock" | "outofstock" | "onbackorder";
	image?: AdminImage | null;
	image_id?: number | null;
	attributes: Record<string, string>;
}

export interface AdminProduct {
	id: number;
	type: "simple" | "variable" | string;
	name: string;
	slug: string;
	sku: string;
	status: "publish" | "draft" | "pending" | "private" | string;
	featured: boolean;
	regular_price: string;
	sale_price: string;
	price: string;
	manage_stock: boolean;
	stock_quantity: number | null;
	stock_status: "instock" | "outofstock" | "onbackorder" | string;
	categories: Array<{ id: number; name: string; slug: string }>;
	image: AdminImage | null;
	gallery: AdminImage[];
	date_modified: string | null;
	variation_count?: number;
	min_price?: string;
	max_price?: string;
	short_description?: string;
	description?: string;
	attributes?: AdminProductAttribute[];
	variations?: AdminProductVariation[];
}

export interface AdminOrderSummary {
	id: number;
	number: string;
	status: string;
	total: string;
	item_count: number;
	date_created: string | null;
	customer_name: string;
	phone: string;
	state: string;
	city: string;
	transaction_id: string | null;
	post_tracking_code: string;
}

export interface AdminOrderAddress {
	first_name: string;
	last_name: string;
	phone: string;
	email?: string;
	state: string;
	city: string;
	address_1: string;
	postcode: string;
}

export interface AdminOrderLineItem {
	id: number;
	product_id: number;
	variation_id: number;
	name: string;
	sku: string | null;
	quantity: number;
	subtotal: string;
	total: string;
	image: string | null;
	attributes: Array<{ key: string; value: string }>;
}

export interface AdminOrderNote {
	id: number;
	content: string;
	date_created: string | null;
	customer_note: boolean;
	added_by: string;
}

export interface AdminOrderDetail {
	id: number;
	number: string;
	status: string;
	currency: string;
	total: string;
	subtotal: string;
	shipping_total: string;
	discount_total: string;
	date_created: string | null;
	date_modified: string | null;
	payment_method: string;
	payment_method_title: string;
	transaction_id: string | null;
	bitpay_id_get: string;
	post_tracking_code: string;
	customer_note: string;
	billing: AdminOrderAddress;
	shipping: AdminOrderAddress;
	line_items: AdminOrderLineItem[];
	notes: AdminOrderNote[];
}

export interface AdminDashboardResponse {
	currency: string;
	kpis: {
		todayOrdersCount: number;
		todayPaidCount: number;
		todayRevenue: number;
		monthOrdersCount: number;
		monthRevenue: number;
		processingOrders: number;
		completedOrders: number;
		pendingOrders: number;
		publishedProducts: number;
		draftProducts: number;
		outOfStockCount: number;
	};
	recentOrders: AdminOrderSummary[];
	attentionProducts: AdminProduct[];
}
