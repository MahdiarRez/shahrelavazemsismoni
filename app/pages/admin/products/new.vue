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
	<div class="space-y-4 sm:space-y-6">
		<!-- Consistent Mobile-Friendly Top Header -->
		<header class="flex items-center gap-3 min-w-0">
			<NuxtLink
				:to="localePath('/admin/products')"
				aria-label="بازگشت به لیست محصولات"
				class="min-h-[44px] min-w-[44px] w-11 h-11 sm:min-h-[40px] sm:min-w-[40px] sm:w-10 sm:h-10 rounded-xl bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-800 text-neutral-700 dark:text-neutral-200 flex items-center justify-center shadow-sm transition shrink-0">
				<UIcon name="i-iconamoon-arrow-right-2-bold" size="18" aria-hidden="true" />
			</NuxtLink>
			<div class="min-w-0 flex-1">
				<h1 class="text-lg sm:text-2xl font-bold tracking-tight text-neutral-900 dark:text-neutral-100 truncate">
					افزودن محصول جدید
				</h1>
				<p class="text-xs sm:text-sm text-neutral-500 dark:text-neutral-400 truncate mt-0.5">
					اطلاعات، قیمت، تصاویر و موجودی کالا را ثبت کنید
				</p>
			</div>
		</header>

		<!-- Ready -->
		<AdminProductForm
			v-if="meta"
			:meta="meta"
			@saved="onSaved" />

		<!-- Error State -->
		<div
			v-else-if="error"
			role="alert"
			class="bg-white dark:bg-neutral-900 border border-red-500/25 rounded-2xl p-6 text-center space-y-4 shadow-sm">
			<div class="w-11 h-11 rounded-2xl bg-red-500/10 text-red-600 dark:text-red-400 flex items-center justify-center mx-auto">
				<UIcon name="i-iconamoon-attention-circle-duotone" size="24" aria-hidden="true" />
			</div>
			<p class="text-sm font-semibold text-red-600 dark:text-red-400 leading-relaxed">
				خطا در دریافت اطلاعات پایه فروشگاه (دسته‌بندی‌ها و ویژگی‌ها). لطفاً دوباره تلاش کنید.
			</p>
			<div class="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2.5">
				<button
					type="button"
					@click="refresh()"
					class="inline-flex items-center justify-center min-h-[44px] sm:min-h-[40px] px-5 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs sm:text-sm font-semibold transition">
					تلاش مجدد
				</button>
				<NuxtLink
					:to="localePath('/admin/products')"
					class="inline-flex items-center justify-center min-h-[44px] sm:min-h-[40px] px-5 py-2 rounded-xl text-xs sm:text-sm font-medium bg-neutral-100 hover:bg-neutral-200/80 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-800 dark:text-neutral-200 transition">
					بازگشت به لیست محصولات
				</NuxtLink>
			</div>
		</div>

		<!-- Loading Skeleton -->
		<div
			v-else
			class="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6"
			aria-busy="true"
			aria-label="در حال بارگذاری فرم محصول">
			<div class="lg:col-span-8 space-y-4">
				<div class="h-64 rounded-2xl bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 p-4 animate-pulse shadow-sm" />
				<div class="h-44 rounded-2xl bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 p-4 animate-pulse shadow-sm" />
			</div>
			<div class="lg:col-span-4 space-y-4">
				<div class="h-48 rounded-2xl bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 p-4 animate-pulse shadow-sm" />
				<div class="h-48 rounded-2xl bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 p-4 animate-pulse shadow-sm" />
			</div>
		</div>
	</div>
</template>
