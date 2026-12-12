<!--app/components/ProductCard.vue-->
<script setup>
import { convertMinPriceRangeToToman } from "~~/shared/helpers";

const localePath = useLocalePath();

defineProps({
	products: Object,
});

const hoveredKeys = ref({});
const getCardKey = (product) => product.id || product.sku || product.slug;
const markHovered = (product) => {
	const key = getCardKey(product);
	if (key && !hoveredKeys.value[key]) {
		hoveredKeys.value[key] = true;
	}
};
</script>

<template>
	<article
		v-for="product in products"
		:key="getCardKey(product)">
		<NuxtLink
			:to="localePath(`/product/${product.sku || product.slug}/${product.slug}`)"
			class="group select-none h-full">
			<div
				@mouseenter="markHovered(product)"
				class="cursor-pointer transition ease-[ease] duration-300 md:hover:bg-[#efefef36] dark:md:hover:bg-[#141313] rounded-[32px]">
				<div
					class="relative pb-[133%] dark:shadow-[0_8px_24px_rgba(0,0,0,.5)] rounded-[32px] overflow-hidden">
					<NuxtImg
						v-if="hoveredKeys[getCardKey(product)] && product.galleryImages?.nodes?.[0]?.sourceUrl"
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
							product.galleryImages?.nodes?.[0]?.sourceUrl ? 'group-hover:opacity-0' : '',
						]" />
				</div>
				<div
					class="grid gap-0.5 pt-3 pb-4 px-1.5 md:px-3 text-sm font-medium text-right">
					<div class="bidi-auto">{{ product.name }}</div>
					<div class="flex flex-row justify-end gap-3 items-center">
						<div
							class="font-normal text-xs opacity-80 text-[#5f5f5f] dark:text-[#a3a3a3] text-right ml-auto bidi-auto"
							v-for="value in product.productCategories?.nodes">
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
