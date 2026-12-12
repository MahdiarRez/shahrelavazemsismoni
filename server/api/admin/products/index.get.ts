import { defineEventHandler, getQuery } from "h3";
import { requireAdminSession, wpAdminFetch } from "~~/server/utils/adminAuth";

export default defineEventHandler(async (event) => {
	const session = await requireAdminSession(event);
	const query = getQuery(event);

	return await wpAdminFetch(event, "/products", {
		userId: session.id,
		query: {
			page: query.page,
			per_page: query.per_page,
			search: query.search,
			category: query.category,
			status: query.status,
			stock_status: query.stock_status,
			type: query.type,
		},
	});
});
