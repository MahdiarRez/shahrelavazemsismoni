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

const [
	{ data: meta, pending: metaPending, error: metaError, refresh: refreshMeta },
	{ data: prodRes, pending: prodPending, error: prodError, refresh: refreshProd },
] = await Promise.all([
	useAsyncData<AdminMetaResponse>("admin-meta", () =>
		adminFetch<AdminMetaResponse>("/api/admin/meta"),
	),
	useAsyncData<{ product: AdminProduct }>(
		() => `admin-product-${productId.value}`,
		() => adminFetch(`/api/admin/products/${productId.value}`),
		{ watch: [productId] },
	),
]);

const pending = computed(() => prodPending.value || metaPending.value);
const loadError = computed(() => prodError.value || metaError.value);
const isReady = computed(() => Boolean(meta.value && prodRes.value?.product));

async function refresh() {
	await Promise.all([refreshMeta(), refreshProd()]);
}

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
					ویرایش محصول
				</h1>
				<p class="text-xs sm:text-sm text-neutral-500 dark:text-neutral-400 truncate mt-0.5">
					{{ prodRes?.product?.name || `شناسه محصول #${productId}` }}
				</p>
			</div>
		</header>

		<!-- Loading Skeleton -->
		<div
			v-if="pending && !isReady"
			class="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6"
			aria-busy="true"
			aria-label="در حال بارگذاری اطلاعات محصول">
			<div class="lg:col-span-8 space-y-4">
				<div class="bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-2xl p-4 sm:p-5 space-y-4 shadow-sm">
					<div class="h-5 w-28 rounded-md bg-neutral-200/80 dark:bg-neutral-800 animate-pulse" />
					<div class="h-11 rounded-xl bg-neutral-100 dark:bg-neutral-800/70 animate-pulse" />
					<div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
						<div class="h-11 rounded-xl bg-neutral-100 dark:bg-neutral-800/70 animate-pulse" />
						<div class="h-11 rounded-xl bg-neutral-100 dark:bg-neutral-800/70 animate-pulse" />
					</div>
					<div class="h-28 rounded-xl bg-neutral-100 dark:bg-neutral-800/70 animate-pulse" />
				</div>
				<div class="h-44 rounded-2xl bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 p-4 animate-pulse shadow-sm" />
			</div>
			<div class="lg:col-span-4 space-y-4">
				<div class="h-52 rounded-2xl bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 p-4 animate-pulse shadow-sm" />
				<div class="h-48 rounded-2xl bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 p-4 animate-pulse shadow-sm" />
			</div>
		</div>

		<!-- Error State -->
		<div
			v-else-if="loadError && !isReady"
			role="alert"
			class="bg-white dark:bg-neutral-900 border border-red-500/25 rounded-2xl p-6 text-center space-y-4 shadow-sm">
			<div class="w-11 h-11 rounded-2xl bg-red-500/10 text-red-600 dark:text-red-400 flex items-center justify-center mx-auto">
				<UIcon name="i-iconamoon-attention-circle-duotone" size="24" aria-hidden="true" />
			</div>
			<p class="text-sm font-semibold text-red-600 dark:text-red-400 leading-relaxed">
				محصول یافت نشد یا خطایی در دریافت اطلاعات رخ داد.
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

		<!-- Ready -->
		<AdminProductForm
			v-else-if="meta && prodRes?.product"
			:meta="meta"
			:initial-product="prodRes.product"
			@saved="onSaved"
			@deleted="onDeleted" />
	</div>
</template>
