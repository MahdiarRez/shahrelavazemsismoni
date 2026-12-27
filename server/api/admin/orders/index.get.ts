import { defineEventHandler, getQuery } from "h3";
import { requireAdminSession, wpAdminFetch } from "~~/server/utils/adminAuth";

export default defineEventHandler(async (event) => {
	const session = await requireAdminSession(event);
	const query = getQuery(event);

	return await wpAdminFetch(event, "/orders", {
		session,
		query: {
			page: query.page,
			per_page: query.per_page,
			status: query.status,
			search: query.search,
		},
	});
});
