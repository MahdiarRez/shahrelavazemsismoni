import { createError, defineEventHandler, readBody } from "h3";
import { parsePositiveIntParam, requireAdminSession, wpAdminFetch } from "~~/server/utils/adminAuth";
import { updateOrderSchema } from "~~/server/utils/adminSchemas";
import { invalidateCatalogCache } from "~~/server/utils/cacheInvalidation";

export default defineEventHandler(async (event) => {
	const session = await requireAdminSession(event);
	const id = parsePositiveIntParam(event, "id", "شناسه سفارش نامعتبر است");

	const body = await readBody(event);
	const parsed = updateOrderSchema.safeParse(body);

	if (!parsed.success) {
		throw createError({
			statusCode: 400,
			message: parsed.error.issues[0]?.message || "اطلاعات بروزرسانی سفارش نامعتبر است",
		});
	}

	const res = await wpAdminFetch(event, `/orders/${id}`, {
		method: "PATCH",
		body: parsed.data,
		session,
	});

	if (parsed.data.status) {
		await invalidateCatalogCache();
	}

	return res;
});
