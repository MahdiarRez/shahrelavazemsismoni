import { z } from "zod";
import { toEnglishDigits } from "~~/shared/helpers";

export const adminLoginSchema = z.object({
	username: z.string().trim().min(1, "نام کاربری الزامی است"),
	password: z.string().min(1, "رمز عبور الزامی است"),
});

const optionalPriceField = z
	.union([z.string(), z.number(), z.null()])
	.optional()
	.transform((val) => {
		if (val === undefined) return undefined;
		if (val === null || val === "") return "";
		return toEnglishDigits(String(val)).replace(/[^\d.]/g, "");
	});

const optionalIntField = z
	.union([z.string(), z.number(), z.null()])
	.optional()
	.transform((val) => {
		if (val === undefined) return undefined;
		if (val === null || val === "") return null;
		const parsed = Number(toEnglishDigits(String(val)).replace(/\D/g, ""));
		return Number.isFinite(parsed) ? Math.max(0, Math.floor(parsed)) : null;
	});

export const productAttributeSchema = z.object({
	name: z.string().trim().min(1, "نام ویژگی الزامی است"),
	slug: z.string().trim().optional().default(""),
	options: z.array(z.string().trim().min(1)).min(1, "حداقل یک مقدار برای ویژگی لازم است"),
});

export const productVariationSchema = z.object({
	id: z.number().int().nonnegative().optional(),
	sku: z.string().trim().optional().default(""),
	regular_price: optionalPriceField,
	sale_price: optionalPriceField,
	manage_stock: z.boolean().optional(),
	stock_quantity: optionalIntField,
	stock_status: z.enum(["instock", "outofstock", "onbackorder"]).optional(),
	image_id: z.number().int().nonnegative().nullable().optional(),
	attributes: z.record(z.string(), z.string()),
});

const baseProductSchema = z.object({
	name: z.string().trim().min(1, "نام محصول الزامی است"),
	type: z.enum(["simple", "variable"]),
	slug: z.string().trim().optional(),
	sku: z.string().trim().optional(),
	status: z.enum(["publish", "draft", "pending", "private"]),
	featured: z.boolean().optional(),
	short_description: z.string().optional(),
	description: z.string().optional(),
	category_ids: z.array(z.number().int().positive()).optional(),
	image_id: z.number().int().nonnegative().nullable().optional(),
	gallery_image_ids: z.array(z.number().int().positive()).optional(),
	regular_price: optionalPriceField,
	sale_price: optionalPriceField,
	manage_stock: z.boolean().optional(),
	stock_quantity: optionalIntField,
	stock_status: z.enum(["instock", "outofstock", "onbackorder"]).optional(),
	attributes: z.array(productAttributeSchema).optional(),
	variations: z.array(productVariationSchema).optional(),
	sync_variations: z.boolean().optional(),
});

export const createProductSchema = baseProductSchema.extend({
	type: z.enum(["simple", "variable"]).default("simple"),
	status: z.enum(["publish", "draft", "pending", "private"]).default("publish"),
	featured: z.boolean().optional().default(false),
	sync_variations: z.boolean().optional().default(true),
});

export const updateProductSchema = baseProductSchema.partial();

export const updateOrderSchema = z.object({
	status: z
		.enum(["pending", "processing", "on-hold", "completed", "cancelled", "refunded", "failed"])
		.optional(),
	post_tracking_code: z
		.string()
		.optional()
		.transform((val) => (val === undefined ? undefined : toEnglishDigits(val).trim())),
	note: z.string().trim().optional(),
});

export const addOrderNoteSchema = z.object({
	note: z.string().trim().min(1, "متن یادداشت الزامی است"),
	is_customer_note: z.boolean().optional().default(false),
});
