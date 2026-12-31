import { defineEventHandler, getQuery } from "h3";
import { parsePositiveIntParam, requireAdminSession, wpAdminFetch } from "~~/server/utils/adminAuth";
import { invalidateCatalogCache } from "~~/server/utils/cacheInvalidation";

export default defineEventHandler(async (event) => {
	const session = await requireAdminSession(event);
	const id = parsePositiveIntParam(event, "id", "شناسه محصول نامعتبر است");

	const { force } = getQuery(event);
	const forceValue = Array.isArray(force) ? force[0] : force;
	const shouldForce = forceValue === "1" || forceValue === "true";
	const res = await wpAdminFetch(event, `/products/${id}`, {
		method: "DELETE",
		query: shouldForce ? { force: "1" } : undefined,
		session,
	});

	await invalidateCatalogCache();
	return res;
});
