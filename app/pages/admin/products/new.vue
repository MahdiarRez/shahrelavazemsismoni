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

const {
	data: meta,
	error,
	refresh,
} = await useAsyncData<AdminMetaResponse>("admin-meta", () =>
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
		v-else-if="error"
		class="p-6 rounded-3xl bg-red-500/10 border border-red-500/20 text-center space-y-3">
		<p class="text-sm font-medium text-red-600 dark:text-red-400">
			خطا در دریافت اطلاعات پایه فروشگاه (دسته‌بندی‌ها و ویژگی‌ها). لطفاً دوباره تلاش کنید.
		</p>
		<button
			type="button"
			@click="refresh()"
			class="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold transition">
			تلاش مجدد
		</button>
	</div>
	<div
		v-else
		class="h-64 rounded-3xl bg-neutral-200/70 dark:bg-neutral-800/70 animate-pulse" />
</template>
