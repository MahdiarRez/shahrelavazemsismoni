<script setup lang="ts">
import type { AdminMetaResponse, AdminProduct } from "~~/shared/types/admin";

definePageMeta({
	layout: "admin",
	middleware: ["admin-auth"],
});

useSeoMeta({
	title: "افزودن محصول جدید",
	robots: "noindex, nofollow",
});

const { adminFetch } = useAdminApi();
const localePath = useLocalePath();

const { data: meta } = await useAsyncData<AdminMetaResponse>("admin-meta", () =>
	adminFetch<AdminMetaResponse>("/api/admin/meta"),
);

async function onSaved(product: AdminProduct) {
	await navigateTo(localePath(`/admin/products/${product.id}`));
}
</script>

<template>
	<AdminProductForm
		v-if="meta"
		:meta="meta"
		@saved="onSaved" />
	<div
		v-else
		class="h-64 rounded-3xl bg-neutral-200/70 dark:bg-neutral-800/70 animate-pulse" />
</template>
