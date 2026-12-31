// app/gql/queries/getProduct.ts
import { gql } from "nuxt-graphql-request/utils";

const PRODUCT_DETAIL_FIELDS = `
	__typename
	... on SimpleProduct {
		databaseId
		sku
		slug
		name
		regularPrice
		salePrice
		stockStatus
		stockQuantity
		description
		productCategories {
			nodes {
				name
				slug
			}
		}
		image {
			sourceUrl(size: LARGE)
		}
		galleryImages {
			nodes {
				sourceUrl(size: LARGE)
			}
		}
		related(first: 50) {
			nodes {
				... on VariableProduct {
					sku
					slug
					name
					regularPrice
					salePrice
					stockStatus
					stockQuantity
					variations(first: 100) {
						nodes {
							stockStatus
							stockQuantity
						}
					}
					image {
						sourceUrl(size: WOOCOMMERCE_THUMBNAIL)
					}
					galleryImages {
						nodes {
							sourceUrl(size: WOOCOMMERCE_THUMBNAIL)
						}
					}
				}
				... on SimpleProduct {
					sku
					slug
					name
					regularPrice
					salePrice
					stockStatus
					stockQuantity
					image {
						sourceUrl(size: WOOCOMMERCE_THUMBNAIL)
					}
					galleryImages {
						nodes {
							sourceUrl(size: WOOCOMMERCE_THUMBNAIL)
						}
					}
				}
			}
		}
	}
	... on VariableProduct {
		databaseId
		sku
		slug
		name
		regularPrice
		stockStatus
		stockQuantity
		productCategories {
			nodes {
				name
				slug
			}
		}
		salePrice
		description

		image {
			sourceUrl(size: LARGE)
		}

		galleryImages {
			nodes {
				sourceUrl(size: LARGE)
			}
		}

		variations(first: 100, where: { orderby: { field: NAME, order: DESC } }) {
			nodes {
				databaseId
				stockStatus
				stockQuantity
				regularPrice
				salePrice
				image {
					sourceUrl(size: LARGE)
				}
				attributes {
					nodes {
						name
						value
					}
				}
			}
		}

		related(first: 50) {
			nodes {
				... on VariableProduct {
					sku
					slug
					name
					regularPrice
					salePrice
					stockStatus
					stockQuantity
					variations(first: 100) {
						nodes {
							stockStatus
							stockQuantity
						}
					}
					image {
						sourceUrl(size: WOOCOMMERCE_THUMBNAIL)
					}
					galleryImages {
						nodes {
							sourceUrl(size: WOOCOMMERCE_THUMBNAIL)
						}
					}
				}
				... on SimpleProduct {
					sku
					slug
					name
					regularPrice
					salePrice
					stockStatus
					stockQuantity
					image {
						sourceUrl(size: WOOCOMMERCE_THUMBNAIL)
					}
					galleryImages {
						nodes {
							sourceUrl(size: WOOCOMMERCE_THUMBNAIL)
						}
					}
				}
			}
		}
	}
`;

export const getProductQuery = gql`
	query getProduct($sku: ID!) {
		product(id: $sku, idType: SKU) {
			${PRODUCT_DETAIL_FIELDS}
		}
	}
`;

export const getProductBySlugQuery = gql`
	query getProductBySlug($slug: ID!) {
		product(id: $slug, idType: SLUG) {
			${PRODUCT_DETAIL_FIELDS}
		}
	}
`;
