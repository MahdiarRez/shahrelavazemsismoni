import { z } from "zod";
import { toEnglishDigits } from "~~/shared/helpers";

export const adminLoginSchema = z.object({
	username: z.string().trim().min(1, "نام کاربری الزامی است"),
	password: z.string().min(1, "رمز عبور الزامی است"),
});

const optionalPriceField = z
	.union([z.string(), z.number(), z.null()])
	.optional()
	.transform((val, ctx) => {
		if (val === undefined) return undefined;
		if (val === null) return "";
		const raw = toEnglishDigits(String(val)).trim();
		if (raw === "") return "";
		if (raw.includes("-")) {
			ctx.addIssue({
				code: z.ZodIssueCode.custom,
				message: "قیمت نمی‌تواند منفی باشد",
			});
			return z.NEVER;
		}
		const cleaned = raw.replace(/[,،\s]/g, "");
		if (!/^\d+(?:\.\d+)?$/.test(cleaned)) {
			ctx.addIssue({
				code: z.ZodIssueCode.custom,
				message: "فرمت قیمت نامعتبر است",
			});
			return z.NEVER;
		}
		const parsed = Number(cleaned);
		if (!Number.isFinite(parsed) || parsed < 0) {
			ctx.addIssue({
				code: z.ZodIssueCode.custom,
				message: "قیمت نامعتبر است",
			});
			return z.NEVER;
		}
		return cleaned;
	});

const optionalIntField = z
	.union([z.string(), z.number(), z.null()])
	.optional()
	.transform((val, ctx) => {
		if (val === undefined) return undefined;
		if (val === null) return null;
		const raw = toEnglishDigits(String(val)).trim();
		if (raw === "") return null;
		if (raw.includes("-")) {
			ctx.addIssue({
				code: z.ZodIssueCode.custom,
				message: "تعداد موجودی نمی‌تواند منفی باشد",
			});
			return z.NEVER;
		}
		const cleaned = raw.replace(/[,،\s]/g, "");
		if (!/^\d+$/.test(cleaned)) {
			ctx.addIssue({
				code: z.ZodIssueCode.custom,
				message: "تعداد موجودی باید یک عدد صحیح غیرمنفی باشد",
			});
			return z.NEVER;
		}
		const parsed = Number(cleaned);
		if (!Number.isSafeInteger(parsed) || parsed < 0) {
			ctx.addIssue({
				code: z.ZodIssueCode.custom,
				message: "تعداد موجودی نامعتبر است",
			});
			return z.NEVER;
		}
		return parsed;
	});

function validateSalePriceRule(
	data: { regular_price?: string; sale_price?: string },
	ctx: z.RefinementCtx,
	requireRegularWhenSalePresent: boolean,
) {
	if (!data.sale_price) return;
	const saleNum = Number(data.sale_price);
	if (!Number.isFinite(saleNum) || saleNum <= 0) return;

	if (data.regular_price === undefined) {
		if (requireRegularWhenSalePresent) {
			ctx.addIssue({
				code: z.ZodIssueCode.custom,
				path: ["sale_price"],
				message: "برای ثبت قیمت فروش ویژه، ابتدا قیمت عادی معتبر وارد کنید",
			});
		}
		return;
	}

	const regNum = data.regular_price === "" ? 0 : Number(data.regular_price);
	if (!Number.isFinite(regNum) || regNum <= 0 || saleNum >= regNum) {
		ctx.addIssue({
			code: z.ZodIssueCode.custom,
			path: ["sale_price"],
			message: "برای ثبت قیمت فروش ویژه، قیمت عادی معتبر وارد کنید و قیمت ویژه باید کمتر از قیمت عادی باشد",
		});
	}
}

export const productAttributeSchema = z.object({
	name: z.string().trim().min(1, "نام ویژگی الزامی است"),
	slug: z.string().trim().optional().default(""),
	options: z.array(z.string().trim().min(1)).min(1, "حداقل یک مقدار برای ویژگی لازم است"),
});

export const productVariationSchema = z
	.object({
		id: z.number().int().nonnegative().optional(),
		sku: z.string().trim().optional().default(""),
		regular_price: optionalPriceField,
		sale_price: optionalPriceField,
		manage_stock: z.boolean().optional(),
		stock_quantity: optionalIntField,
		stock_status: z.enum(["instock", "outofstock", "onbackorder"]).optional(),
		image_id: z.number().int().nonnegative().nullable().optional(),
		attributes: z.record(z.string(), z.string()),
	})
	.superRefine((data, ctx) => {
		validateSalePriceRule(data, ctx, false);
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

export const createProductSchema = baseProductSchema
	.extend({
		type: z.enum(["simple", "variable"]).default("simple"),
		status: z.enum(["publish", "draft", "pending", "private"]).default("publish"),
		featured: z.boolean().optional().default(false),
		sync_variations: z.boolean().optional().default(true),
	})
	.superRefine((data, ctx) => {
		if (data.type === "simple") {
			validateSalePriceRule(data, ctx, true);
		}
	});

export const updateProductSchema = baseProductSchema.partial().superRefine((data, ctx) => {
	validateSalePriceRule(data, ctx, false);
});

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
