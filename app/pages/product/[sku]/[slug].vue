<!--app/pages/product/[id].vue-->
<script setup>
import { Swiper, SwiperSlide } from "swiper/vue";
import { Navigation, Pagination, Thumbs } from "swiper/modules";

// Import Swiper styles
import "swiper/css";
import "swiper/css/navigation";
import "swiper/css/pagination";

import { toPersianDigits } from "~~/shared/helpers";
import {
	getRemainingCanAdd,
	getStorefrontStockInfo,
} from "~~/shared/utils/stock";

const { isOpenImageSliderModal } = useComponents();
const localePath = useLocalePath();
const { locale } = useI18n();
const route = useRoute();
const { cart, handleAddToCart, addToCartButtonStatus } = useCart();

const modules = [Navigation, Pagination, Thumbs];
const thumbsSwiper = ref(null);
const setThumbsSwiper = (swiper) => {
	thumbsSwiper.value = swiper;
};

const formatStockCount = (count) =>
	locale.value === "fa" ? toPersianDigits(String(count)) : String(count);

const routeSku = computed(() => {
	const sku = route.params.sku;
	if (sku && sku !== "null" && sku !== "undefined") return String(sku);
	return route.params.slug ? String(route.params.slug) : "";
});

const routeSlug = computed(() => {
	const slug = route.params.slug;
	if (slug && slug !== "null" && slug !== "undefined") return String(slug);
	return "";
});

const { data: productData, pending } = await useFetch("/api/product", {
	query: { sku: routeSku, slug: routeSlug },
	transform: (data) => data?.product ?? null,
	lazy: true,
	watch: [routeSku, routeSlug],
});

const product = computed(() => productData.value || {});

const selectedVariation = ref(null);

const sizeOrder = [
	"xxs",
	"xs",
	"s",
	"m",
	"l",
	"xl",
	"2xl",
	"23-24",
	"25",
	"26-27",
	"28-29",
	"30",
	"31-32",
	"33",
	"34-25",
];

const sortedVariations = computed(() => {
	if (!product.value?.variations?.nodes) return [];
	return [...product.value.variations.nodes].sort((a, b) => {
		const aSize = a.attributes?.nodes[0]?.value?.toLowerCase() || "";
		const bSize = b.attributes?.nodes[0]?.value?.toLowerCase() || "";
		return sizeOrder.indexOf(aSize) - sizeOrder.indexOf(bSize);
	});
});

// مدیریت انتخاب پیش‌فرض Variation و ریست هنگام تغییر محصول در ناوبری کلاینت
watch(routeSku, () => {
	selectedVariation.value = null;
});

watchEffect(() => {
	if (sortedVariations.value.length === 0) {
		selectedVariation.value = null;
		return;
	}
	const currentId = selectedVariation.value?.databaseId;
	const stillValid =
		currentId &&
		sortedVariations.value.some((v) => v.databaseId === currentId);
	if (!stillValid) {
		const variationInStock = sortedVariations.value.find(
			(v) => !getStorefrontStockInfo(v).isOutOfStock,
		);
		selectedVariation.value = variationInStock || sortedVariations.value[0];
	}
});

const hasVariations = computed(() => sortedVariations.value.length > 0);

const displayRegularPrice = computed(() =>
	hasVariations.value
		? selectedVariation.value?.regularPrice || product.value?.regularPrice
		: product.value?.regularPrice,
);

const displaySalePrice = computed(() => {
	if (hasVariations.value && selectedVariation.value) {
		return selectedVariation.value.salePrice || null;
	}
	return product.value?.salePrice || null;
});

const activeStockInfo = computed(() => {
	if (hasVariations.value) {
		if (!selectedVariation.value) {
			return getStorefrontStockInfo(null);
		}
		return getStorefrontStockInfo(selectedVariation.value);
	}
	if (!product.value?.databaseId) {
		return getStorefrontStockInfo(null);
	}
	return getStorefrontStockInfo(product.value);
});

const inCartQuantity = computed(() => {
	if (hasVariations.value && selectedVariation.value?.databaseId) {
		const targetVarId = selectedVariation.value.databaseId;
		return cart.value
			.filter((item) => item.variation?.node?.databaseId === targetVarId)
			.reduce((sum, item) => sum + (item.quantity || 0), 0);
	}
	if (product.value?.databaseId) {
		const targetProdId = product.value.databaseId;
		return cart.value
			.filter(
				(item) =>
					!item.variation?.node?.databaseId &&
					item.product?.node?.databaseId === targetProdId,
			)
			.reduce((sum, item) => sum + (item.quantity || 0), 0);
	}
	return 0;
});

const remainingCanAdd = computed(() =>
	getRemainingCanAdd(activeStockInfo.value.quantity, inCartQuantity.value),
);

const isMaxInCart = computed(
	() =>
		!activeStockInfo.value.isOutOfStock &&
		remainingCanAdd.value !== null &&
		remainingCanAdd.value <= 0 &&
		inCartQuantity.value > 0,
);

const isAvailable = computed(() => {
	if (hasVariations.value) {
		return !!selectedVariation.value && !activeStockInfo.value.isOutOfStock;
	}
	return !activeStockInfo.value.isOutOfStock && !!product.value?.databaseId;
});

const onAddToCart = () => {
	if (!isAvailable.value || isMaxInCart.value) return;
	if (hasVariations.value && selectedVariation.value?.databaseId) {
		handleAddToCart(
			product.value?.databaseId || selectedVariation.value.databaseId,
			1,
			selectedVariation.value.databaseId,
			activeStockInfo.value.quantity,
		);
	} else if (product.value?.databaseId) {
		handleAddToCart(
			product.value.databaseId,
			1,
			undefined,
			activeStockInfo.value.quantity,
		);
	}
};
</script>

<template>
	<ProductSeo
		v-if="product?.name"
		:info="product" />
	<ProductSkeleton v-if="pending && !product.name" />
	<div
		v-else-if="!product.name"
		class="min-h-[60vh] flex flex-col items-center justify-center text-center p-6 space-y-4"
		dir="rtl">
		<UIcon
			name="i-iconamoon-attention-circle-duotone"
			size="48"
			class="text-neutral-400" />
		<h1 class="text-xl font-bold text-neutral-800 dark:text-neutral-100">
			محصول مورد نظر یافت نشد
		</h1>
		<p class="text-sm text-neutral-500 dark:text-neutral-400">
			ممکن است این کالا حذف شده یا نشانی آن تغییر کرده باشد.
		</p>
		<NuxtLink
			:to="localePath('/shop')"
			class="px-5 py-2.5 rounded-full bg-secondary-600 text-white text-sm font-semibold hover:bg-secondary-500 transition">
			بازگشت به فروشگاه
		</NuxtLink>
	</div>
	<div
		v-else
		class="justify-center flex flex-col lg:flex-row-reverse lg:mx-5">
		<ButtonBack />
		<div class="mr-6 mt-5 pt-2.5 max-xl:hidden">
			<swiper
				:modules="modules"
				@swiper="setThumbsSwiper"
				class="product-images-thumbs w-14">
				<swiper-slide
					class="cursor-pointer rounded-xl overflow-hidden border-2 border-white dark:border-black">
					<AppImage
						:alt="product?.name"
						aspect-ratio="1/1"
						class="h-full w-full border-2 border-white bg-neutral-200 dark:bg-neutral-800 dark:border-black rounded-[10px]"
						:src="product?.image?.sourceUrl" />
				</swiper-slide>
				<swiper-slide
					class="cursor-pointer rounded-xl overflow-hidden border-2 border-white dark:border-black"
					v-for="(node, i) in product.galleryImages?.nodes"
					:key="i">
					<AppImage
						:alt="product.name"
						aspect-ratio="1/1"
						class="h-full w-full border-2 border-white bg-neutral-200 dark:bg-neutral-800 dark:border-black rounded-[10px]"
						:src="node?.sourceUrl" />
				</swiper-slide>
			</swiper>
		</div>
		<div
			class="flex lg:p-5 lg:gap-5 flex-col lg:flex-row-reverse lg:border lg:border-transparent lg:dark:border-[#262626] lg:rounded-[32px] lg:shadow-[0_1px_20px_rgba(0,0,0,.15)] lg:mt-3.5 select-none">
			<div class="relative">
				<swiper
					:style="{
						'--swiper-navigation-color': '#000',
						'--swiper-pagination-color': 'rgb(0 0 0 / 50%)',
					}"
					:spaceBetween="2"
					:slidesPerView="1.5"
					:pagination="{
						dynamicBullets: true,
					}"
					:navigation="true"
					:modules="modules"
					:thumbs="{ swiper: thumbsSwiper }"
					class="lg:w-[530px] lg:h-[530px] xl:w-[600px] xl:h-[600px] lg:rounded-2xl">
					<swiper-slide @click="isOpenImageSliderModal = true">
						<AppImage
							:alt="product.name"
							priority
							loading="eager"
							aspect-ratio="1/1"
							class="h-full w-full cursor-zoom-in"
							img-class="object-cover"
							:src="product.image?.sourceUrl" />
					</swiper-slide>
					<swiper-slide
						@click="isOpenImageSliderModal = true"
						v-for="(node, i) in product.galleryImages?.nodes"
						:key="i">
						<AppImage
							:alt="product.name"
							loading="lazy"
							aspect-ratio="1/1"
							class="h-full w-full cursor-zoom-in"
							img-class="object-cover"
							:src="node?.sourceUrl" />
					</swiper-slide>
				</swiper>
			</div>
			<ImageSliderWithModal
				:product="product"
				v-model="isOpenImageSliderModal" />
			<div class="w-full lg:max-w-[28rem] lg:min-w-80">
				<div
					class="flex-col flex gap-4 lg:max-h-[530px] xl:max-h-[600px] overflow-hidden">
					<div
						class="p-3 lg:pb-4 lg:p-0 border-b border-[#efefef] dark:border-[#262626]">
						<h1
							class="text-2xl font-semibold mb-0.5 text-right bidi-auto">
							{{ product.name }}
						</h1>
						<NuxtLink
							v-if="product.productCategories?.nodes?.[0]?.slug"
							:to="
								localePath(
									`/shop?category=${encodeURIComponent(
										product.productCategories.nodes[0].slug,
									)}`,
								)
							"
							class="text-sm font-medium mb-1 text-right opacity-50 block md:hover:text-primary-600 md:hover:opacity-90 transition-all duration-300 cursor-pointer">
							{{ product.productCategories.nodes[0].name }}
						</NuxtLink>
						<ProductPrice
							:sale-price="displaySalePrice"
							:regular-price="displayRegularPrice" />
					</div>

					<div
						class="pb-4 px-3 lg:px-0 border-b border-[#efefef] dark:border-[#262626]">
						<template v-if="hasVariations">
							<div
								v-if="selectedVariation?.attributes?.nodes?.length"
								class="text-sm font-semibold leading-5 opacity-50 flex flex-row gap-1 justify-start">
								{{ $t("product.size") }} :
								<div>
									{{
										selectedVariation.attributes.nodes
											.map((attr) => attr.value)
											.join(", ")
									}}
								</div>
							</div>
							<div class="flex gap-2 mt-2 mb-4 flex-wrap">
								<label
									class="py-1.5 px-3.5 rounded-full cursor-pointer select-varitaion border-2 border-[#9b9b9b] dark:border-[#8c8c8c] transition-all duration-200 inline-flex items-center gap-1.5"
									v-for="variation in sortedVariations"
									:key="variation.databaseId"
									:class="[
										getStorefrontStockInfo(variation).isOutOfStock
											? 'disabled'
											: '',
										selectedVariation?.databaseId ===
										variation.databaseId
											? 'selected-varitaion'
											: '',
									]">
									<input
										type="radio"
										class="sr-only"
										name="variation"
										:value="variation"
										:disabled="
											getStorefrontStockInfo(variation).isOutOfStock
										"
										v-model="selectedVariation" />
									<span
										class="font-semibold uppercase"
										:title="`${$t('product.size')}: ${variation.attributes.nodes
											?.map((attr) => attr.value)
											.join(', ')}`">
										{{
											variation.attributes.nodes
												?.map((attr) => attr.value)
												.join(", ")
										}}
									</span>
									<span
										v-if="getStorefrontStockInfo(variation).isLowStock"
										class="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 tabular-nums leading-none">
										{{
											$t("product.variation_left", {
												count: formatStockCount(
													getStorefrontStockInfo(variation).quantity,
												),
											})
										}}
									</span>
								</label>
							</div>
						</template>

						<!-- Stock Notice (shown when out of stock, quantity < 10, or max stock already in cart) -->
						<div
							v-if="!isAvailable"
							role="status"
							aria-live="polite"
							class="mb-3 px-3.5 py-2.5 rounded-2xl bg-red-500/10 border border-red-500/25 text-red-700 dark:text-red-300 text-xs sm:text-sm font-semibold flex items-center gap-2 text-right">
							<UIcon
								name="i-iconamoon-close-circle-1-duotone"
								size="18"
								class="shrink-0 text-red-500"
								aria-hidden="true" />
							<span>{{ $t("product.out_of_stock_notice") }}</span>
						</div>
						<div
							v-else-if="isMaxInCart"
							role="status"
							aria-live="polite"
							class="mb-3 px-3.5 py-2.5 rounded-2xl bg-amber-500/10 border border-amber-500/25 text-amber-800 dark:text-amber-300 text-xs sm:text-sm font-semibold flex items-center gap-2 text-right tabular-nums">
							<UIcon
								name="i-iconamoon-attention-circle-duotone"
								size="18"
								class="shrink-0 text-amber-500"
								aria-hidden="true" />
							<span>{{ $t("product.max_in_cart") }}</span>
						</div>
						<div
							v-else-if="activeStockInfo.isLowStock"
							role="status"
							aria-live="polite"
							class="mb-3 px-3.5 py-2.5 rounded-2xl bg-amber-500/10 border border-amber-500/25 text-amber-800 dark:text-amber-300 text-xs sm:text-sm font-semibold flex items-center gap-2 text-right tabular-nums">
							<UIcon
								name="i-iconamoon-attention-circle-duotone"
								size="18"
								class="shrink-0 text-amber-500"
								aria-hidden="true" />
							<span>
								{{
									$t("product.low_stock_detail", {
										count: formatStockCount(activeStockInfo.quantity),
									})
								}}
							</span>
						</div>

						<div class="flex">
							<button
								type="button"
								@click="onAddToCart"
								:disabled="addToCartButtonStatus !== 'add' || !isAvailable || isMaxInCart"
								class="button-bezel w-full h-14 rounded-full relative tracking-wide font-semibold text-white text-sm flex justify-center items-center disabled:opacity-50 disabled:cursor-not-allowed">
								<Transition name="slide-up">
									<div
										v-if="!isAvailable"
										class="absolute">
										{{ $t("product.out_of_stock") || "ناموجود" }}
									</div>
									<div
										v-else-if="isMaxInCart"
										class="absolute px-3 text-xs sm:text-sm">
										{{ $t("product.max_in_cart") }}
									</div>
									<div
										v-else-if="addToCartButtonStatus === 'add'"
										class="absolute">
										{{ $t("cart.add_to_cart") }}
									</div>
									<UIcon
										v-else-if="
											addToCartButtonStatus === 'loading'
										"
										class="absolute"
										name="i-svg-spinners-90-ring-with-bg"
										size="22" />
									<div
										v-else-if="
											addToCartButtonStatus === 'added'
										"
										class="absolute">
										{{ $t("cart.added_to_cart") }}
									</div>
								</Transition>
							</button>
							<ButtonWishlist :product="product" />
						</div>
					</div>
					<div class="px-3 lg:px-0 overflow-y-auto text-right">
						<div class="text-base mb-2 font-semibold">
							{{ $t("product.featured_information") }}
						</div>
						<div class="description leading-7 text-sm bidi-auto">
							<div v-html="product.description"></div>
						</div>
					</div>
				</div>
			</div>
		</div>
	</div>
	<div
		v-if="product.name || pending"
		class="text-lg lg:text-xl lg:text-center text-right font-semibold mt-4 pt-4 px-3 border-t border-[#efefef] dark:border-[#262626] lg:border-none">
		{{ $t("product.shop_similar") }}
	</div>
	<div
		v-if="product.name || pending"
		class="grid grid-cols-1 xs:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 3xl:grid-cols-7 gap-4 px-3 lg:px-5 xl:px-8 mt-4 lg:mt-5">
		<ProductCard :products="product.related?.nodes" />
		<ProductsSkeleton v-if="pending && !product.name" />
	</div>
</template>

<style lang="postcss">
.product-images-thumbs .swiper-wrapper {
	@apply flex-col max-h-[600px] overflow-y-auto gap-3;
}
.product-images-thumbs .swiper-slide-thumb-active {
	@apply border-black dark:border-white;
}
.swiper-button-next,
.swiper-button-prev {
	@apply bg-white/50 hover:bg-white p-3.5 m-2 rounded-full flex items-center justify-center shadow transition backdrop-blur-sm;
}

.swiper-button-prev.swiper-button-disabled,
.swiper-button-next.swiper-button-disabled {
	@apply hidden;
}

.swiper-pagination {
	@apply bg-white/50 shadow-sm rounded-full py-1 backdrop-blur-sm;
}

.selected-varitaion,
.select-varitaion:hover:not(.disabled) {
	@apply border-secondary-600 dark:border-secondary-600 text-secondary-600 bg-primary-50;
}

.disabled {
	@apply opacity-40 cursor-default;
}

.button-bezel {
	box-shadow: 0 0 0 var(--button-outline, 0px) rgb(222, 92, 92, 0.3),
		inset 0 -1px 1px 0 rgba(0, 0, 0, 0.25),
		inset 0 1px 0 0 rgba(255, 255, 255, 0.3), 0 1px 2px 0 rgba(0, 0, 0, 0.5);
	@apply bg-secondary-600 outline-none tracking-[-0.125px] transition scale-[var(--button-scale,1)] duration-200;
	&:hover {
		@apply bg-secondary-500;
	}
	&:active {
		--button-outline: 4px;
		--button-scale: 0.975;
	}
}

.description ul li {
	padding-right: 0.938rem;
	border-right: 2px solid #e9124b98;
	text-align: right;
}

.slide-up-enter-active,
.slide-up-leave-active {
	transition: transform 0.3s ease 0s, opacity 0.3s ease 0s;
}

.slide-up-enter-from {
	opacity: 0;
	transform: translateY(-30px) scale(0);
}

.slide-up-leave-to {
	opacity: 0;
	transform: translateY(30px) scale(0);
}
</style>
