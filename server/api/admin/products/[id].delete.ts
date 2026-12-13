import { createError, defineEventHandler, getQuery, getRouterParam } from "h3";
import { requireAdminSession, wpAdminFetch } from "~~/server/utils/adminAuth";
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

	const { force } = getQuery(event);
	const forceValue = Array.isArray(force) ? force[0] : force;
	const shouldForce = forceValue === "1" || forceValue === "true";
	const res = await wpAdminFetch(event, `/products/${id}`, {
		method: "DELETE",
		query: shouldForce ? { force: "1" } : undefined,
		userId: session.id,
	});

	await invalidateCatalogCache();
	return res;
});
