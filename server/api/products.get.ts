import { getProductsQuery } from "~/gql/queries/getProducts";
import { requestQuery } from "~~/server/utils/wpgraphql";
import type { H3Event } from "h3";

function parseProductsVariables(event: H3Event) {
	const query = getQuery(event);

	const toBool = (value: unknown) =>
		value === "true" || value === "1" ? true : null;

	const firstNum = Number(query.first);
	const first = Number.isFinite(firstNum) && firstNum > 0 ? firstNum : 21;

	return {
		after: query.after ? String(query.after) : null,
		first,
		search: query.search ? String(query.search) : null,

		// The `category` query param carries the category *slug* (the stable
		// canonical key). WooGraphQL's `categoryIn` filters by slug, which —
		// unlike the `category`/name filter — is immune to display-name edits.
		categorySlugs: query.category
			? [decodeURIComponent(String(query.category))]
			: null,
		onSale: toBool(query.onSale),
		featured: toBool(query.featured),
		order: (query.orderby as string)?.toUpperCase() || "DESC",
		field: (query.fieldby as string)?.toUpperCase() || "DATE",
	};
}

export default cachedEventHandler(
	async (event) => {
		const variables = parseProductsVariables(event);

		try {
			return await requestQuery(getProductsQuery, variables);
		} catch (error) {
			console.error("خطا در اجرای کوئری محصولات:", error);
			throw createError({
				statusCode: 500,
				message: "Server GraphQL Error",
			});
		}
	},
	{
		maxAge: 60,
		swr: true,
		getKey: (event) =>
			`products:${JSON.stringify(parseProductsVariables(event))}`,
	},
);
