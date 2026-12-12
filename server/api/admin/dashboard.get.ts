import { defineEventHandler } from "h3";
import { requireAdminSession, wpAdminFetch } from "~~/server/utils/adminAuth";

export default defineEventHandler(async (event) => {
	const session = await requireAdminSession(event);
	return await wpAdminFetch(event, "/dashboard", {
		userId: session.id,
	});
});
