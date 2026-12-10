<script setup lang="ts">
import type { AdminMetaResponse, AdminProduct } from "~~/shared/types/admin";

definePageMeta({
	layout: "admin",
	middleware: ["admin-auth"],
});

useSeoMeta({
	title: "ویرایش محصول",
	robots: "noindex, nofollow",
});

const route = useRoute();
const localePath = useLocalePath();
const { adminFetch } = useAdminApi();

const productId = computed(() => route.params.id as string);

const [{ data: meta }, { data: prodRes, pending, error, refresh }] = await Promise.all([
	useAsyncData<AdminMetaResponse>("admin-meta", () =>
		adminFetch<AdminMetaResponse>("/api/admin/meta"),
	),
	useAsyncData<{ product: AdminProduct }>(
		() => `admin-product-${productId.value}`,
		() => adminFetch(`/api/admin/products/${productId.value}`),
		{ watch: [productId] },
	),
]);

function onSaved(updated: AdminProduct) {
	if (prodRes.value) {
		prodRes.value = { product: updated };
	}
}

async function onDeleted() {
	await navigateTo(localePath("/admin/products"));
}
</script>

<template>
	<div v-if="pending && !prodRes" class="h-72 rounded-3xl bg-neutral-200/70 dark:bg-neutral-800/70 animate-pulse" />
	<div
		v-else-if="error && !prodRes"
		class="p-6 rounded-3xl bg-red-500/10 border border-red-500/20 text-center space-y-3">
		<p class="text-sm font-medium text-red-600 dark:text-red-400">
			محصول یافت نشد یا خطایی رخ داد.
		</p>
		<div class="flex justify-center gap-2">
			<button
				type="button"
				@click="refresh()"
				class="px-4 py-2 rounded-xl bg-red-600 text-white text-xs font-semibold">
				تلاش مجدد
			</button>
			<NuxtLink
				:to="localePath('/admin/products')"
				class="px-4 py-2 rounded-xl bg-neutral-200 dark:bg-neutral-800 text-xs font-medium">
				بازگشت به لیست
			</NuxtLink>
		</div>
	</div>
	<AdminProductForm
		v-else-if="meta && prodRes?.product"
		:meta="meta"
		:initial-product="prodRes.product"
		@saved="onSaved"
		@deleted="onDeleted" />
</template>
