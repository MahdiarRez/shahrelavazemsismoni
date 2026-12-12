import { createError, defineEventHandler, getRouterParam } from "h3";
import { requireAdminSession, wpAdminFetch } from "~~/server/utils/adminAuth";

export default defineEventHandler(async (event) => {
	const session = await requireAdminSession(event);
	const id = Number(getRouterParam(event, "id"));

	if (!Number.isInteger(id) || id <= 0) {
		throw createError({
			statusCode: 400,
			message: "شناسه محصول نامعتبر است",
		});
	}

	return await wpAdminFetch(event, `/products/${id}`, {
		userId: session.id,
	});
});
