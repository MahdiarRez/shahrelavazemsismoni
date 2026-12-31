import { defineEventHandler } from "h3";
import { parsePositiveIntParam, requireAdminSession, wpAdminFetch } from "~~/server/utils/adminAuth";

export default defineEventHandler(async (event) => {
	const session = await requireAdminSession(event);
	const id = parsePositiveIntParam(event, "id", "شناسه محصول نامعتبر است");

	return await wpAdminFetch(event, `/products/${id}`, {
		session,
	});
});
