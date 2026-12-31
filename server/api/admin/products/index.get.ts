import { createError, defineEventHandler, getQuery } from "h3";
import { requireAdminSession, wpAdminFetch } from "~~/server/utils/adminAuth";
import { listProductsQuerySchema } from "~~/server/utils/adminSchemas";

export default defineEventHandler(async (event) => {
	const session = await requireAdminSession(event);
	const parsed = listProductsQuerySchema.safeParse(getQuery(event));
	if (!parsed.success) {
		throw createError({
			statusCode: 400,
			message: parsed.error.issues[0]?.message || "پارامترهای فیلتر محصولات نامعتبر است",
		});
	}

	return await wpAdminFetch(event, "/products", {
		session,
		query: parsed.data,
	});
});
