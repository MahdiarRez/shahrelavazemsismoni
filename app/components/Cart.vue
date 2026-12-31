<!--app/components/Cart.vue-->
<script setup>
import { toPersianDigits } from "~~/shared/helpers";
import { getCartItemStockState } from "~~/shared/utils/stock";

const { locale } = useI18n();
const { cart, increment, decrement, updatingItemKeys, removingItemKeys } = useCart();
const { order } = useCheckout();
const isItemUpdating = (key) => updatingItemKeys.value.includes(key);
const formatStockCount = (count) =>
	locale.value === "fa" ? toPersianDigits(String(count)) : String(count);
</script>

<template>
	<div
		class="select-none mx-3 lg:mx-5 lg:bottom-0 lg:top-0 lg:mb-5 shadow-2xl mt-20 rounded-[2rem] left-0 fixed flex z-50 bg-white/85 dark:bg-black/85 dark:border dark:border-white/10 cart-button-bezel backdrop-blur-sm overflow-hidden">
		<Transition
			name="fade"
			mode="out-in">
			<PaymentSuccessful v-if="order?.orderNumber && !cart.length" />
			<div
				v-else-if="cart.length"
				class="flex w-full h-full max-md:flex-col max-md:max-h-[calc(100vh-92px)] max-md:overflow-auto">
				<div class="w-[calc(100vw-24px)] sm:w-full md:w-80 relative">
					<div
						class="md:absolute h-full w-full overflow-auto max-h-[44dvh] md:max-h-[80dvh] overflow-y-auto">
						<div
							v-for="product in cart.slice().reverse()"
							:key="product.key"
							class="flex flex-row bg-black/5 dark:bg-white/10 m-3 p-3 gap-3 rounded-3xl items-center group relative max-md:pl-2">
							<AppImage
								:src="
									product.variation?.node?.image?.sourceUrl ||
									product.product?.node?.image?.sourceUrl
								"
								:alt="product.product?.node?.name || ''"
								aspect-ratio="4/5"
								class="w-20 h-24 sm:w-24 sm:h-28 rounded-2xl flex-shrink-0 shadow-md"
								img-class="rounded-2xl" />
							<div class="flex-1 gap-1 flex flex-col items-start">
								<div
									class="font-medium text-sm text-right mb-0.5 line-clamp-2 overflow-hidden text-ellipsis bidi-auto">
									{{ product.product?.node?.name }}
								</div>
								<ProductPrice
									class="text-right"
									:sale-price="
										product.variation?.node?.salePrice || product.product?.node?.salePrice
									"
									:regular-price="
										product.variation?.node?.regularPrice ||
										product.product?.node?.regularPrice ||
										product.product?.node?.price
									"
									:quantity="product.quantity"
									variant="cart" />
								<div
									class="text-xs flex gap-2 font-medium text-neutral-600 opacity-90 dark:text-neutral-300">
									<div
										class="flex flex-col items-start gap-1 bidi-auto">
										<div v-if="product.variation?.attributes?.length">
											{{ $t("product.size") }} :
											{{
												product.variation.attributes
													.map((attr) =>
														(attr.value || "").toUpperCase(),
													)
													.join(", ")
											}}
										</div>
										<div>
											{{ $t("product.quantity") }} :
											{{ product.quantity }}
										</div>
										<div
											v-if="getCartItemStockState(product).isOutOfStock"
											class="text-[11px] font-semibold text-red-600 dark:text-red-400">
											{{ $t("cart.item_out_of_stock") }}
										</div>
										<div
											v-else-if="getCartItemStockState(product).exceedsStock"
											class="text-[11px] font-semibold text-red-600 dark:text-red-400 tabular-nums">
											{{
												$t("cart.item_exceeds_stock", {
													count: formatStockCount(getCartItemStockState(product).maxStock),
												})
											}}
										</div>
										<div
											v-else-if="getCartItemStockState(product).isLowStock"
											class="text-[11px] font-semibold text-amber-700 dark:text-amber-300 tabular-nums">
											{{
												$t("product.low_stock_badge", {
													count: formatStockCount(getCartItemStockState(product).maxStock),
												})
											}}
										</div>
									</div>
								</div>
							</div>
							<div
								class="absolute md:opacity-0 group-hover:opacity-100 bottom-2 sm:bottom-[unset] sm:top-2 left-2 md:-top-1 md:-left-1 transition space-y-0.5 flex flex-row sm:flex-col p-0.5 dark:bg-white/10 bg-black/10 backdrop-blur border dark:border-white/5 border-black/5 items-center justify-center rounded-full">
								<button
									type="button"
									aria-label="افزایش تعداد"
									:disabled="
										isItemUpdating(product.key) ||
										getCartItemStockState(product).isOutOfStock ||
										getCartItemStockState(product).remainingToAdd === 0
									"
									@click="increment(product.key)"
									class="dark:bg-white/10 bg-white/50 dark:hover:bg-white/30 hover:bg-white/100 transition-all rounded-full p-0.5 w-7 h-7 flex items-center justify-center disabled:opacity-40 disabled:cursor-not-allowed">
									<UIcon
										size="14"
										name="i-iconamoon-sign-plus"
										class="text-black dark:text-white"
										aria-hidden="true" />
								</button>
								<span
									v-if="!isItemUpdating(product.key)"
									class="text-center text-sm py-1 mx-3 sm:mx-0"
									>{{ product.quantity }}</span
								>
								<div v-else class="w-7 h-7 flex items-center justify-center">
									<UIcon name="i-svg-spinners-90-ring-with-bg" size="14" class="text-secondary-600 dark:text-secondary-400" />
								</div>
								<div
									class="dark:bg-white/10 bg-white/50 dark:hover:bg-white/30 hover:bg-white/100 transition-all rounded-full p-0.5 w-7 h-7 flex items-center justify-center"
									:class="{ 'opacity-40 pointer-events-none': isItemUpdating(product.key) }">
									<UIcon
										size="14"
										:name="
											product.quantity > 1
												? 'i-iconamoon-sign-minus'
												: 'i-iconamoon-trash-light'
										"
										class="text-black dark:text-white cursor-pointer"
										@click="decrement(product.key)" />
								</div>
							</div>
						</div>
					</div>
				</div>
				<Checkout />
			</div>
			<EmptyCart v-else />
		</Transition>
	</div>
</template>

<style lang="postcss">
.cart-button-bezel {
	box-shadow: inset 0 -1px 1px 0 rgba(0, 0, 0, 0.2),
		inset 0 1px 0 0 rgba(255, 255, 255, 0.05);
}
</style>
