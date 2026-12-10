// app/gql/queries/getProduct.ts
import { gql } from "nuxt-graphql-request/utils";

export const getProductQuery = gql`
	query getProduct($sku: ID!) {
		product(id: $sku, idType: SKU) {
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

				variations(where: { orderby: { field: NAME, order: DESC } }) {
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
		}
	}
`;
