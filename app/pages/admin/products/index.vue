<script setup lang="ts">
import { toPersianDigits } from "~~/shared/helpers";
import type { AdminMetaResponse, AdminProduct } from "~~/shared/types/admin";
import { storePriceToFormattedToman } from "~~/shared/utils/adminCurrency";

definePageMeta({
	layout: "admin",
	middleware: ["admin-auth"],
});

useSeoMeta({
	title: "مدیریت محصولات",
	robots: "noindex, nofollow",
});

const route = useRoute();
const router = useRouter();
const localePath = useLocalePath();
const { adminFetch } = useAdminApi();

const search = ref((route.query.search || "").toString());
const category = ref((route.query.category || "").toString());
const status = ref((route.query.status || "any").toString());
const stockStatus = ref((route.query.stock_status || "").toString());
const page = ref(Number(route.query.page || 1) || 1);

const quickEditTarget = ref<AdminProduct | null>(null);

const { data: metaData } = await useAsyncData<AdminMetaResponse>("admin-meta", () =>
	adminFetch<AdminMetaResponse>("/api/admin/meta"),
);

const {
	data: productsData,
	pending,
	error,
	refresh,
} = await useAsyncData<{
	items: AdminProduct[];
	total: number;
	total_pages: number;
	page: number;
	currency: string;
}>(
	"admin-products",
	() =>
		adminFetch("/api/admin/products", {
			query: {
				page: page.value,
				per_page: 20,
				search: search.value || undefined,
				category: category.value || undefined,
				status: status.value || "any",
				stock_status: stockStatus.value || undefined,
			},
		}),
	{
		watch: [page],
	},
);

const currency = computed(() => productsData.value?.currency || metaData.value?.currency || "IRR");

const initialPath = route.path;
let isComponentUnmounted = false;
let searchDebounceTimer: ReturnType<typeof setTimeout> | null = null;

function cancelPendingSearch() {
	if (searchDebounceTimer !== null) {
		clearTimeout(searchDebounceTimer);
		searchDebounceTimer = null;
	}
}

function syncQueryToUrl() {
	if (isComponentUnmounted || route.path !== initialPath) return;
	router.replace({
		query: {
			...(search.value ? { search: search.value } : {}),
			...(category.value ? { category: category.value } : {}),
			...(status.value !== "any" ? { status: status.value } : {}),
			...(stockStatus.value ? { stock_status: stockStatus.value } : {}),
		},
	});
}

function triggerFilterReload() {
	if (isComponentUnmounted || route.path !== initialPath) return;
	syncQueryToUrl();
	if (page.value !== 1) {
		page.value = 1;
	} else {
		refresh();
	}
}

let skipNextSearchWatch = false;
let skipNextFilterWatch = false;

function scheduleDebouncedSearch() {
	cancelPendingSearch();
	searchDebounceTimer = setTimeout(() => {
		searchDebounceTimer = null;
		triggerFilterReload();
	}, 350);
}

onBeforeUnmount(() => {
	isComponentUnmounted = true;
	cancelPendingSearch();
});

watch(search, () => {
	if (skipNextSearchWatch) {
		skipNextSearchWatch = false;
		return;
	}
	scheduleDebouncedSearch();
});

watch([category, status, stockStatus], () => {
	if (skipNextFilterWatch) {
		skipNextFilterWatch = false;
		return;
	}
	triggerFilterReload();
});

watch(
	() => route.query,
	(q) => {
		if (isComponentUnmounted || route.path !== initialPath) return;
		const nextSearch = (q.search || "").toString();
		const nextCategory = (q.category || "").toString();
		const nextStatus = (q.status || "any").toString();
		const nextStockStatus = (q.stock_status || "").toString();
		const nextPage = Number(q.page || 1) || 1;

		let changed = false;
		let filterChanged = false;
		if (nextSearch !== search.value) {
			cancelPendingSearch();
			skipNextSearchWatch = true;
			search.value = nextSearch;
			changed = true;
		}
		if (nextCategory !== category.value) {
			category.value = nextCategory;
			filterChanged = true;
		}
		if (nextStatus !== status.value) {
			status.value = nextStatus;
			filterChanged = true;
		}
		if (nextStockStatus !== stockStatus.value) {
			stockStatus.value = nextStockStatus;
			filterChanged = true;
		}
		if (filterChanged) {
			skipNextFilterWatch = true;
			changed = true;
		}
		if (nextPage !== page.value) {
			page.value = nextPage;
			return;
		}
		if (changed) {
			refresh();
		}
	},
);

function onProductQuickUpdated(updated: AdminProduct) {
	if (!productsData.value) return;
	productsData.value = {
		...productsData.value,
		items: productsData.value.items.map((p) => (p.id === updated.id ? updated : p)),
	};
}

function formatProductPriceRange(p: AdminProduct): string {
	if (p.type === "variable" && p.min_price && p.max_price && p.min_price !== p.max_price) {
		return `${storePriceToFormattedToman(p.min_price, currency.value)} تا ${storePriceToFormattedToman(p.max_price, currency.value)} تومان`;
	}
	const price = p.sale_price || p.price || p.regular_price;
	return price ? `${storePriceToFormattedToman(price, currency.value)} تومان` : "بدون قیمت";
}
</script>

<template>
	<div class="space-y-5">
		<!-- Header -->
		<div class="flex flex-wrap items-center justify-between gap-3">
			<div>
				<h1 class="text-xl sm:text-2xl font-bold">{{ $t("admin.products.title") }}</h1>
				<p class="text-xs text-neutral-500">
					{{ toPersianDigits(productsData?.total || 0) }} کالا ثبت شده است
				</p>
			</div>
			<NuxtLink
				:to="localePath('/admin/products/new')"
				class="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-2xl text-xs sm:text-sm font-semibold bg-[#23a26d] dark:bg-[#40d195] text-white dark:text-black hover:brightness-110 transition">
				<UIcon name="i-iconamoon-sign-plus-bold" size="17" />
				<span>{{ $t("admin.products.new_product") }}</span>
			</NuxtLink>
		</div>

		<!-- Filters -->
		<div
			class="bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-3xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
			<div class="relative">
				<input
					v-model="search"
					type="text"
					placeholder="جستجو با نام یا کد SKU..."
					class="w-full h-10 pr-9 pl-3 rounded-xl text-xs sm:text-sm bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 outline-none" />
				<UIcon
					name="i-iconamoon-search-bold"
					size="16"
					class="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400" />
			</div>

			<select
				v-model="category"
				class="h-10 px-3 rounded-xl text-xs sm:text-sm bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 outline-none">
				<option value="">همه دسته‌بندی‌ها</option>
				<option
					v-for="cat in metaData?.categories || []"
					:key="cat.id"
					:value="cat.slug">
					{{ cat.name }} ({{ toPersianDigits(cat.count) }})
				</option>
			</select>

			<select
				v-model="stockStatus"
				class="h-10 px-3 rounded-xl text-xs sm:text-sm bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 outline-none">
				<option value="">همه وضعیت‌های موجودی</option>
				<option value="instock">موجود</option>
				<option value="outofstock">ناموجود</option>
			</select>

			<select
				v-model="status"
				class="h-10 px-3 rounded-xl text-xs sm:text-sm bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 outline-none">
				<option value="any">همه وضعیت‌های انتشار</option>
				<option value="publish">منتشر شده</option>
				<option value="draft">پیش‌نویس</option>
			</select>
		</div>

		<!-- Error Banner -->
		<div
			v-if="error"
			class="p-4 sm:p-5 rounded-3xl bg-red-500/10 border border-red-500/20 flex flex-wrap items-center justify-between gap-3">
			<p class="text-xs sm:text-sm font-medium text-red-600 dark:text-red-400">
				خطا در دریافت لیست محصولات از سرور. لطفاً دوباره تلاش کنید.
			</p>
			<button
				type="button"
				@click="refresh()"
				class="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold transition">
				تلاش مجدد
			</button>
		</div>

		<!-- Loading -->
		<div v-if="pending && !productsData" class="space-y-3">
			<div
				v-for="i in 5"
				:key="i"
				class="h-20 rounded-2xl bg-neutral-200/70 dark:bg-neutral-800/70 animate-pulse" />
		</div>

		<!-- Product List -->
		<div
			v-else-if="productsData?.items?.length"
			class="space-y-3 transition-opacity duration-150"
			:class="{ 'opacity-60 pointer-events-none': pending }">
			<div
				v-if="pending"
				class="flex items-center justify-center gap-2 text-xs text-neutral-500 py-1">
				<UIcon name="i-svg-spinners-90-ring-with-bg" size="15" />
				<span>در حال بروزرسانی لیست...</span>
			</div>
			<div
				v-for="prod in productsData.items"
				:key="prod.id"
				class="bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-2xl sm:rounded-3xl p-3.5 sm:p-4 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 hover:shadow-sm transition">
				<div class="flex items-center gap-3 min-w-0 flex-1">
					<NuxtLink
						:to="localePath(`/admin/products/${prod.id}`)"
						class="w-14 h-16 rounded-xl bg-neutral-100 dark:bg-neutral-800 overflow-hidden shrink-0 flex items-center justify-center">
						<img
							v-if="prod.image?.url"
							:src="prod.image.url"
							:alt="prod.name"
							class="w-full h-full object-cover" />
						<UIcon v-else name="i-iconamoon-file-image-duotone" size="22" class="text-neutral-400" />
					</NuxtLink>

					<div class="min-w-0 space-y-1">
						<div class="flex items-center gap-2 flex-wrap">
							<NuxtLink
								:to="localePath(`/admin/products/${prod.id}`)"
								class="text-sm font-bold hover:text-[#23a26d] transition truncate">
								{{ prod.name }}
							</NuxtLink>
							<span
								v-if="prod.status !== 'publish'"
								class="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-neutral-200 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400">
								پیش‌نویس
							</span>
							<span
								v-if="prod.type === 'variable'"
								class="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-blue-500/10 text-blue-600 dark:text-blue-400">
								متغیر ({{ toPersianDigits(prod.variation_count || 0) }})
							</span>
						</div>

						<div class="flex flex-wrap items-center gap-3 text-xs text-neutral-500">
							<span class="font-bold text-neutral-800 dark:text-neutral-200">
								{{ formatProductPriceRange(prod) }}
							</span>
							<span v-if="prod.sku" class="font-mono text-[11px]">
								SKU: {{ prod.sku }}
							</span>
							<span
								:class="[
									'px-2 py-0.5 rounded-full text-[11px] font-semibold',
									prod.stock_status === 'instock'
										? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
										: 'bg-red-500/10 text-red-600 dark:text-red-400',
								]">
								{{
									prod.stock_status === "instock"
										? prod.manage_stock && prod.stock_quantity !== null
											? `موجود (${toPersianDigits(prod.stock_quantity)})`
											: "موجود"
										: "ناموجود"
								}}
							</span>
						</div>
					</div>
				</div>

				<div class="flex items-center gap-2 shrink-0 w-full sm:w-auto justify-end">
					<button
						type="button"
						@click="quickEditTarget = prod"
						class="px-3 py-1.5 rounded-xl text-xs font-medium bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 transition">
						ویرایش سریع
					</button>
					<NuxtLink
						:to="localePath(`/admin/products/${prod.id}`)"
						class="px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-neutral-900 dark:bg-white text-white dark:text-black hover:opacity-90 transition">
						ویرایش کامل
					</NuxtLink>
				</div>
			</div>

			<!-- Pagination -->
			<div
				v-if="productsData.total_pages > 1"
				class="flex items-center justify-center gap-2 pt-3">
				<button
					type="button"
					:disabled="page <= 1"
					@click="page--"
					class="px-3.5 py-1.5 rounded-xl text-xs font-medium bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 disabled:opacity-40">
					قبلی
				</button>
				<span class="text-xs text-neutral-500 px-2">
					صفحه {{ toPersianDigits(page) }} از {{ toPersianDigits(productsData.total_pages) }}
				</span>
				<button
					type="button"
					:disabled="page >= productsData.total_pages"
					@click="page++"
					class="px-3.5 py-1.5 rounded-xl text-xs font-medium bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 disabled:opacity-40">
					بعدی
				</button>
			</div>
		</div>

		<!-- Empty -->
		<div
			v-else-if="!error"
			class="bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-3xl p-10 text-center space-y-3">
			<p class="text-sm font-medium text-neutral-500">محصولی با این فیلترها یافت نشد.</p>
		</div>

		<!-- Quick Edit Modal -->
		<AdminProductQuickEditModal
			:product="quickEditTarget"
			:currency="currency"
			@close="quickEditTarget = null"
			@updated="onProductQuickUpdated" />
	</div>
</template>
