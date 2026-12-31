<!--app/components/ProductCard.vue-->
<script setup>
import { toPersianDigits } from "~~/shared/helpers";
import { getStorefrontStockInfo } from "~~/shared/utils/stock";

const localePath = useLocalePath();
const { locale } = useI18n();

defineProps({
	products: Object,
});

const formatStockCount = (count) =>
	locale.value === "fa" ? toPersianDigits(String(count)) : String(count);
</script>

<template>
	<article v-for="product in products" :key="product.sku || product.slug || product.id">
		<NuxtLink
			:to="localePath(`/product/${product.sku || product.slug}/${product.slug}`)"
			class="group select-none h-full block">
			<div
				class="cursor-pointer transition ease-[ease] duration-300 md:hover:bg-[#efefef36] dark:md:hover:bg-[#141313] rounded-[32px]">
				<div
					class="relative pb-[133%] dark:shadow-[0_8px_24px_rgba(0,0,0,.5)] rounded-[32px] overflow-hidden">
					<NuxtImg
						v-if="product.galleryImages?.nodes?.[0]?.sourceUrl"
						:alt="product.name"
						loading="lazy"
						:title="product.name"
						:src="product.galleryImages.nodes[0].sourceUrl"
						class="absolute h-full w-full dark:bg-neutral-800 bg-neutral-200 object-cover rounded-[24px]" />
					<NuxtImg
						:alt="product.name"
						loading="lazy"
						:title="product.name"
						:src="product?.image?.sourceUrl"
						:class="[
							'absolute h-full w-full dark:bg-neutral-800 bg-neutral-200 object-cover transition-opacity duration-300',
							{ 'group-hover:opacity-0': Boolean(product.galleryImages?.nodes?.[0]?.sourceUrl) },
							{ 'opacity-65 grayscale-[25%]': getStorefrontStockInfo(product).isOutOfStock },
						]" />

					<!-- Stock Badge (only shown when out of stock or quantity < 10) -->
					<div
						v-if="getStorefrontStockInfo(product).isOutOfStock"
						class="absolute top-2.5 right-2.5 z-10 inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-neutral-900/85 text-white backdrop-blur-sm shadow-sm">
						<UIcon name="i-iconamoon-close-circle-1-duotone" size="13" aria-hidden="true" />
						<span>{{ $t("product.out_of_stock") }}</span>
					</div>
					<div
						v-else-if="getStorefrontStockInfo(product).isLowStock"
						class="absolute top-2.5 right-2.5 z-10 inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-500/95 dark:bg-amber-400 text-neutral-950 backdrop-blur-sm shadow-sm tabular-nums">
						<UIcon name="i-iconamoon-attention-circle-duotone" size="13" aria-hidden="true" />
						<span>
							{{
								$t("product.low_stock_badge", {
									count: formatStockCount(getStorefrontStockInfo(product).quantity),
								})
							}}
						</span>
					</div>
				</div>
				<div
					class="grid gap-0.5 pt-3 pb-4 px-1.5 md:px-3 text-sm font-medium text-right">
					<div class="bidi-auto">{{ product.name }}</div>
					<div class="flex flex-row justify-end gap-3 items-center">
						<div
							class="font-normal text-xs opacity-80 text-[#5f5f5f] dark:text-[#a3a3a3] text-right ml-auto bidi-auto"
							v-for="value in product.productCategories?.nodes"
							:key="value.slug || value.name">
							{{ value.name }}
						</div>
					</div>
					<ProductPrice
						:sale-price="product.salePrice"
						:regular-price="product.regularPrice"
						variant="card" />
				</div>
			</div>
		</NuxtLink>
	</article>
</template>
