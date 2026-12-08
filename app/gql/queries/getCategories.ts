// app/gql/queries/getCategories.ts

export const getCategoriesQuery = `
	query getCategories {
		productCategories(first: 100, where: { orderby: COUNT, order: DESC }) {
			nodes {
				id
				name
				slug
				image {
					sourceUrl(size: MEDIUM_LARGE)
				}
				products(where: { stockStatus: IN_STOCK }, first: 1) {
					nodes {
						id
					}
				}
			}
		}
	}
`;
