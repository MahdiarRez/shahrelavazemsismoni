// app/gql/mutations/emptyCart.ts

export const emptyCartMutation = `
	mutation emptyCart($input: EmptyCartInput!) {
		emptyCart(input: $input) {
			cart {
				total
				subtotal
				isEmpty
				contents {
					itemCount
					productCount
					nodes {
						key
					}
				}
			}
		}
	}
`;
