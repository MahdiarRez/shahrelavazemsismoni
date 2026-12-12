import { createError, defineEventHandler, readBody } from "h3";
import { requireAdminSession, wpAdminFetch } from "~~/server/utils/adminAuth";
import { createProductSchema } from "~~/server/utils/adminSchemas";
import { invalidateCatalogCache } from "~~/server/utils/cacheInvalidation";

export default defineEventHandler(async (event) => {
	const session = await requireAdminSession(event);
	const body = await readBody(event);
	const parsed = createProductSchema.safeParse(body);

	if (!parsed.success) {
		throw createError({
			statusCode: 400,
			message: parsed.error.issues[0]?.message || "اطلاعات محصول نامعتبر است",
		});
	}

	const res = await wpAdminFetch(event, "/products", {
		method: "POST",
		body: parsed.data,
		userId: session.id,
	});

	await invalidateCatalogCache();
	return res;
});
