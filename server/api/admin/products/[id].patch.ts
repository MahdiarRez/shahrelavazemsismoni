import { createError, defineEventHandler, getRouterParam, readBody } from "h3";
import { requireAdminSession, wpAdminFetch } from "~~/server/utils/adminAuth";
import { updateProductSchema } from "~~/server/utils/adminSchemas";
import { invalidateCatalogCache } from "~~/server/utils/cacheInvalidation";

export default defineEventHandler(async (event) => {
	const session = await requireAdminSession(event);
	const id = Number(getRouterParam(event, "id"));

	if (!Number.isInteger(id) || id <= 0) {
		throw createError({
			statusCode: 400,
			message: "شناسه محصول نامعتبر است",
		});
	}

	const body = await readBody(event);
	const parsed = updateProductSchema.safeParse(body);

	if (!parsed.success) {
		throw createError({
			statusCode: 400,
			message: parsed.error.issues[0]?.message || "اطلاعات ویرایش محصول نامعتبر است",
		});
	}

	const res = await wpAdminFetch(event, `/products/${id}`, {
		method: "PATCH",
		body: parsed.data,
		userId: session.id,
	});

	await invalidateCatalogCache();
	return res;
});
