<script setup lang="ts">
import type { AdminMetaResponse, AdminProduct } from "~~/shared/types/admin";
import {
	formatAdminNumber,
	storePriceToFormattedToman,
} from "~~/shared/utils/adminCurrency";
import { getAdminProductStockSummary } from "~~/shared/utils/stock";

definePageMeta({
	layout: "admin",
	middleware: ["admin-auth"],
});

useSeoMeta({
	title: "مدیریت محصولات",
	robots: "noindex, nofollow",
});

const localePath = useLocalePath();
const { adminFetch } = useAdminApi();

const {
	filters,
	page,
	setPage,
	bindReload,
} = useAdminQueryFilters({
	defaults: {
		search: "",
		category: "",
		status: "any",
		stock_status: "",
	},
	debouncedKeys: ["search"],
});

const search = filters.search;
const category = filters.category;
const status = filters.status;
const stockStatus = filters.stock_status;

const quickEditTarget = ref<AdminProduct | null>(null);

const {
	data: metaData,
	error: metaError,
	refresh: refreshMeta,
} = await useAsyncData<AdminMetaResponse>("admin-meta", () =>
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

bindReload(() => {
	void refresh();
});

const currency = computed(() => productsData.value?.currency || metaData.value?.currency || "IRR");

const isAllChipsActive = computed(() => !stockStatus.value && status.value === "any");
const hasActiveFilters = computed(
	() =>
		Boolean(search.value.trim()) ||
		Boolean(category.value) ||
		Boolean(stockStatus.value) ||
		status.value !== "any",
);

function resetQuickChips() {
	stockStatus.value = "";
	status.value = "any";
}

function toggleStockFilter(next: "instock" | "lowstock" | "outofstock") {
	stockStatus.value = stockStatus.value === next ? "" : next;
}

function getStockBadge(prod: AdminProduct) {
	return getAdminProductStockSummary(prod, formatAdminNumber);
}

function toggleStatusFilter(next: "publish" | "draft") {
	status.value = status.value === next ? "any" : next;
}

function resetAllFilters() {
	search.value = "";
	category.value = "";
	stockStatus.value = "";
	status.value = "any";
}

function onProductQuickUpdated(updated: AdminProduct) {
	if (!productsData.value) return;
	productsData.value = {
		...productsData.value,
		items: productsData.value.items.map((p) => (p.id === updated.id ? updated : p)),
	};
}

function getProductPriceParts(p: AdminProduct): {
	hasPrice: boolean;
	min?: string;
	max?: string;
	single?: string;
} {
	if (p.type === "variable" && p.min_price && p.max_price && p.min_price !== p.max_price) {
		return {
			hasPrice: true,
			min: storePriceToFormattedToman(p.min_price, currency.value),
			max: storePriceToFormattedToman(p.max_price, currency.value),
		};
	}
	const price = p.sale_price || p.price || p.regular_price;
	if (!price) return { hasPrice: false };
	return {
		hasPrice: true,
		single: storePriceToFormattedToman(price, currency.value),
	};
}
</script>

<template>
	<div class="space-y-4 sm:space-y-6">
		<!-- Page Header -->
		<div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
			<div class="min-w-0">
				<h1 class="text-lg sm:text-2xl font-bold tracking-tight text-balance text-neutral-900 dark:text-neutral-100">
					{{ $t("admin.products.title") }}
				</h1>
				<p class="text-xs sm:text-sm text-neutral-500 dark:text-neutral-400 mt-0.5 tabular-nums">
					{{ formatAdminNumber(productsData?.total || 0) }} کالا ثبت شده است
				</p>
			</div>

			<NuxtLink
				:to="localePath('/admin/products/new')"
				class="inline-flex items-center justify-center gap-2 w-full sm:w-auto min-h-[44px] sm:min-h-[40px] px-4 py-2 rounded-xl text-sm font-semibold bg-[#23a26d] dark:bg-[#40d195] text-white dark:text-neutral-950 hover:brightness-105 active:scale-[0.99] transition shrink-0">
				<UIcon name="i-iconamoon-sign-plus-bold" size="18" aria-hidden="true" />
				<span>{{ $t("admin.products.new_product") }}</span>
			</NuxtLink>
		</div>

		<!-- Search & Category Controls -->
		<div class="space-y-3">
			<div
				class="bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-2xl p-3 sm:p-4 shadow-sm flex flex-col sm:flex-row gap-2.5 sm:gap-3">
				<!-- Full-width Search -->
				<div class="relative flex-1 min-w-0">
					<input
						v-model="search"
						type="search"
						placeholder="جستجو با نام کالا یا کد SKU..."
						aria-label="جستجو در محصولات"
						class="w-full min-h-[44px] h-11 sm:h-10 pr-10 pl-11 rounded-xl text-base sm:text-sm bg-neutral-50 dark:bg-neutral-800/80 border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 outline-none focus:bg-white dark:focus:bg-neutral-900 focus:border-[#23a26d] dark:focus:border-[#40d195] focus:ring-2 focus:ring-[#23a26d]/15 transition" />
					<UIcon
						name="i-iconamoon-search-bold"
						size="17"
						aria-hidden="true"
						class="absolute right-3.5 top-1/2 -translate-y-1/2 text-neutral-400 pointer-events-none" />
					<button
						v-if="search"
						type="button"
						aria-label="پاک کردن جستجو"
						@click="search = ''"
						class="absolute left-0 top-1/2 -translate-y-1/2 min-h-[44px] min-w-[44px] sm:min-h-[40px] sm:min-w-[40px] rounded-xl flex items-center justify-center text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 transition">
						<UIcon name="i-iconamoon-close-bold" size="15" aria-hidden="true" />
					</button>
				</div>

				<!-- Tidy Category Select -->
				<div class="w-full sm:w-56 lg:w-64 shrink-0">
					<select
						v-model="category"
						aria-label="فیلتر دسته‌بندی"
						class="w-full min-h-[44px] h-11 sm:h-10 px-3.5 rounded-xl text-base sm:text-sm bg-neutral-50 dark:bg-neutral-800/80 border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 outline-none focus:bg-white dark:focus:bg-neutral-900 focus:border-[#23a26d] dark:focus:border-[#40d195] focus:ring-2 focus:ring-[#23a26d]/15 transition">
						<option value="">همه دسته‌بندی‌ها</option>
						<option
							v-for="cat in metaData?.categories || []"
							:key="cat.id"
							:value="cat.slug">
							{{ cat.name }} ({{ formatAdminNumber(cat.count) }})
						</option>
					</select>
				</div>
			</div>

			<!-- Horizontally Scrollable One-Tap Status & Stock Filter Chips -->
			<div
				class="-mx-4 px-4 sm:mx-0 sm:px-0 overflow-x-auto [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
				role="group"
				aria-label="فیلترهای سریع موجودی و وضعیت">
				<div class="flex items-center gap-2 min-w-max py-0.5">
					<button
						type="button"
						:aria-pressed="isAllChipsActive"
						@click="resetQuickChips"
						:class="[
							'inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[36px] px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 border transition',
							isAllChipsActive
								? 'bg-[#23a26d] dark:bg-[#40d195] text-white dark:text-neutral-950 border-transparent shadow-sm'
								: 'bg-white dark:bg-neutral-900 border-neutral-200/80 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100/80 dark:hover:bg-neutral-800',
						]">
						<span>همه</span>
					</button>

					<button
						type="button"
						:aria-pressed="stockStatus === 'instock'"
						@click="toggleStockFilter('instock')"
						:class="[
							'inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[36px] px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 border transition',
							stockStatus === 'instock'
								? 'bg-[#23a26d] dark:bg-[#40d195] text-white dark:text-neutral-950 border-transparent shadow-sm'
								: 'bg-white dark:bg-neutral-900 border-neutral-200/80 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100/80 dark:hover:bg-neutral-800',
						]">
						<span
							class="w-1.5 h-1.5 rounded-full shrink-0"
							:class="stockStatus === 'instock' ? 'bg-white dark:bg-neutral-950' : 'bg-emerald-500'"
							aria-hidden="true" />
						<span>موجود</span>
					</button>

					<button
						type="button"
						:aria-pressed="stockStatus === 'lowstock'"
						@click="toggleStockFilter('lowstock')"
						:class="[
							'inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[36px] px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 border transition',
							stockStatus === 'lowstock'
								? 'bg-[#23a26d] dark:bg-[#40d195] text-white dark:text-neutral-950 border-transparent shadow-sm'
								: 'bg-white dark:bg-neutral-900 border-neutral-200/80 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100/80 dark:hover:bg-neutral-800',
						]">
						<span
							class="w-1.5 h-1.5 rounded-full shrink-0"
							:class="stockStatus === 'lowstock' ? 'bg-white dark:bg-neutral-950' : 'bg-amber-500'"
							aria-hidden="true" />
						<span>کم‌موجود (&lt; ۱۰)</span>
					</button>

					<button
						type="button"
						:aria-pressed="stockStatus === 'outofstock'"
						@click="toggleStockFilter('outofstock')"
						:class="[
							'inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[36px] px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 border transition',
							stockStatus === 'outofstock'
								? 'bg-[#23a26d] dark:bg-[#40d195] text-white dark:text-neutral-950 border-transparent shadow-sm'
								: 'bg-white dark:bg-neutral-900 border-neutral-200/80 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100/80 dark:hover:bg-neutral-800',
						]">
						<span
							class="w-1.5 h-1.5 rounded-full shrink-0"
							:class="stockStatus === 'outofstock' ? 'bg-white dark:bg-neutral-950' : 'bg-red-500'"
							aria-hidden="true" />
						<span>ناموجود</span>
					</button>

					<span class="w-px h-5 bg-neutral-200 dark:bg-neutral-800 shrink-0 mx-0.5" aria-hidden="true" />

					<button
						type="button"
						:aria-pressed="status === 'publish'"
						@click="toggleStatusFilter('publish')"
						:class="[
							'inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[36px] px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 border transition',
							status === 'publish'
								? 'bg-[#23a26d] dark:bg-[#40d195] text-white dark:text-neutral-950 border-transparent shadow-sm'
								: 'bg-white dark:bg-neutral-900 border-neutral-200/80 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100/80 dark:hover:bg-neutral-800',
						]">
						<span>منتشر شده</span>
					</button>

					<button
						type="button"
						:aria-pressed="status === 'draft'"
						@click="toggleStatusFilter('draft')"
						:class="[
							'inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[36px] px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 border transition',
							status === 'draft'
								? 'bg-[#23a26d] dark:bg-[#40d195] text-white dark:text-neutral-950 border-transparent shadow-sm'
								: 'bg-white dark:bg-neutral-900 border-neutral-200/80 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100/80 dark:hover:bg-neutral-800',
						]">
						<span>پیش‌نویس</span>
					</button>
				</div>
			</div>
		</div>

		<!-- Meta Error Retry Banner -->
		<div
			v-if="metaError"
			role="alert"
			class="px-4 py-3 rounded-2xl bg-amber-500/10 border border-amber-500/25 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 text-xs sm:text-sm text-amber-800 dark:text-amber-300">
			<div class="flex items-center gap-2 min-w-0">
				<UIcon name="i-iconamoon-attention-circle-duotone" size="18" class="shrink-0" aria-hidden="true" />
				<span>لیست دسته‌بندی‌ها بارگذاری نشد.</span>
			</div>
			<button
				type="button"
				@click="refreshMeta()"
				class="inline-flex items-center justify-center min-h-[44px] sm:min-h-[36px] px-4 py-1.5 rounded-xl bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700 transition w-full sm:w-auto shrink-0">
				تلاش مجدد
			</button>
		</div>

		<!-- Error Banner -->
		<div
			v-if="error"
			role="alert"
			class="p-4 sm:p-5 rounded-2xl bg-red-500/10 border border-red-500/25 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
			<p class="text-xs sm:text-sm font-medium text-red-700 dark:text-red-400">
				خطا در دریافت لیست محصولات از سرور. لطفاً دوباره تلاش کنید.
			</p>
			<button
				type="button"
				@click="refresh()"
				class="inline-flex items-center justify-center min-h-[44px] sm:min-h-[38px] px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold transition w-full sm:w-auto shrink-0">
				تلاش مجدد
			</button>
		</div>

		<!-- Loading Skeletons -->
		<div v-if="pending && !productsData" aria-busy="true" aria-label="در حال بارگذاری محصولات">
			<!-- Mobile Card Skeletons -->
			<div class="md:hidden space-y-3">
				<div
					v-for="i in 4"
					:key="`m-sk-${i}`"
					class="bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-2xl p-4 space-y-3.5 shadow-sm">
					<div class="flex items-start gap-3">
						<div class="w-16 h-16 rounded-xl bg-neutral-200/80 dark:bg-neutral-800 animate-pulse shrink-0" />
						<div class="flex-1 space-y-2 pt-0.5">
							<div class="h-4 w-4/5 rounded-md bg-neutral-200/80 dark:bg-neutral-800 animate-pulse" />
							<div class="h-3 w-1/2 rounded-md bg-neutral-100 dark:bg-neutral-800/70 animate-pulse" />
						</div>
					</div>
					<div class="flex items-center justify-between">
						<div class="h-4 w-28 rounded-md bg-neutral-200/80 dark:bg-neutral-800 animate-pulse" />
						<div class="h-6 w-20 rounded-full bg-neutral-100 dark:bg-neutral-800/70 animate-pulse" />
					</div>
					<div class="grid grid-cols-2 gap-2 pt-3 border-t border-neutral-100 dark:border-neutral-800">
						<div class="h-11 rounded-xl bg-neutral-100 dark:bg-neutral-800/70 animate-pulse" />
						<div class="h-11 rounded-xl bg-neutral-200/70 dark:bg-neutral-800 animate-pulse" />
					</div>
				</div>
			</div>

			<!-- Desktop Table Skeleton -->
			<div class="hidden md:block bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-2xl p-4 space-y-3 shadow-sm">
				<div class="h-9 rounded-xl bg-neutral-100 dark:bg-neutral-800/60 animate-pulse" />
				<div
					v-for="i in 5"
					:key="`d-sk-${i}`"
					class="h-16 rounded-xl bg-neutral-100/80 dark:bg-neutral-800/40 animate-pulse" />
			</div>
		</div>

		<!-- Product List -->
		<div
			v-else-if="productsData?.items?.length"
			class="space-y-4 transition-opacity duration-150"
			:class="{ 'opacity-60 pointer-events-none': pending }">
			<div
				v-if="pending"
				class="flex items-center justify-center gap-2 text-xs text-neutral-500 dark:text-neutral-400 py-1">
				<UIcon name="i-svg-spinners-90-ring-with-bg" size="15" aria-hidden="true" />
				<span>در حال بروزرسانی لیست...</span>
			</div>

			<!-- Mobile Card View (< md) -->
			<div class="md:hidden space-y-3">
				<article
					v-for="prod in productsData.items"
					:key="`m-${prod.id}`"
					class="bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-2xl p-4 space-y-3.5 shadow-sm">
					<!-- Top: Square Thumbnail + Title + Status/SKU -->
					<div class="flex items-start gap-3 min-w-0">
						<NuxtLink
							:to="localePath(`/admin/products/${prod.id}`)"
							class="w-16 h-16 aspect-square rounded-xl bg-neutral-100 dark:bg-neutral-800 overflow-hidden shrink-0 flex items-center justify-center border border-neutral-200/70 dark:border-neutral-700/70">
							<img
								v-if="prod.image?.url"
								:src="prod.image.url"
								:alt="prod.name"
								class="w-full h-full object-cover" />
							<UIcon
								v-else
								name="i-iconamoon-file-image-duotone"
								size="24"
								class="text-neutral-400"
								aria-hidden="true" />
						</NuxtLink>

						<div class="min-w-0 flex-1 space-y-1.5">
							<NuxtLink
								:to="localePath(`/admin/products/${prod.id}`)"
								class="block text-sm font-bold text-neutral-900 dark:text-neutral-100 leading-snug line-clamp-2 hover:text-[#1b8356] dark:hover:text-[#40d195] transition">
								{{ prod.name }}
							</NuxtLink>

							<div class="flex flex-wrap items-center gap-1.5">
								<span
									:class="[
										'inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap leading-tight',
										prod.status === 'publish'
											? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/20'
											: 'bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700',
									]">
									{{ prod.status === "publish" ? "منتشر شده" : "پیش‌نویس" }}
								</span>
								<span
									v-if="prod.type === 'variable'"
									class="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-blue-500/10 text-blue-700 dark:text-blue-300 border border-blue-500/20 whitespace-nowrap tabular-nums leading-tight">
									متغیر ({{ formatAdminNumber(prod.variation_count || 0) }})
								</span>
							</div>

							<div
								v-if="prod.sku"
								dir="ltr"
								class="text-[11px] font-mono text-neutral-500 dark:text-neutral-400 truncate text-right tabular-nums">
								SKU: {{ prod.sku }}
							</div>
						</div>
					</div>

					<!-- Middle: Prominent Toman Price + Stock Indicator -->
					<div class="flex flex-wrap items-center justify-between gap-2 pt-0.5">
						<div class="text-sm font-bold text-neutral-900 dark:text-neutral-100 tabular-nums min-w-0">
							<template v-if="getProductPriceParts(prod).hasPrice">
								<template v-if="getProductPriceParts(prod).min && getProductPriceParts(prod).max">
									<span dir="ltr" class="inline-block tabular-nums">{{ getProductPriceParts(prod).min }}</span>
									<span class="text-xs font-normal text-neutral-500 mx-1">تا</span>
									<span dir="ltr" class="inline-block tabular-nums">{{ getProductPriceParts(prod).max }}</span>
								</template>
								<span v-else dir="ltr" class="inline-block tabular-nums">
									{{ getProductPriceParts(prod).single }}
								</span>
								<span class="text-xs font-normal text-neutral-500 dark:text-neutral-400 mr-1">تومان</span>
							</template>
							<span v-else class="text-xs font-medium text-neutral-400">بدون قیمت</span>
						</div>

						<span
							:class="[
								'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border whitespace-nowrap shrink-0 tabular-nums leading-none',
								getStockBadge(prod).tone === 'instock'
									? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20'
									: getStockBadge(prod).tone === 'lowstock'
										? 'bg-amber-500/10 text-amber-800 dark:text-amber-300 border-amber-500/25'
										: 'bg-red-500/10 text-red-700 dark:text-red-400 border-red-500/20',
							]">
							<span
								class="w-1.5 h-1.5 rounded-full shrink-0"
								:class="
									getStockBadge(prod).tone === 'instock'
										? 'bg-emerald-500'
										: getStockBadge(prod).tone === 'lowstock'
											? 'bg-amber-500'
											: 'bg-red-500'
								"
								aria-hidden="true" />
							<span>{{ getStockBadge(prod).label }}</span>
						</span>
					</div>

					<!-- Bottom 2-Button Action Bar -->
					<div class="grid grid-cols-2 gap-2 pt-3 border-t border-neutral-100 dark:border-neutral-800">
						<button
							type="button"
							@click="quickEditTarget = prod"
							class="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold bg-neutral-100 hover:bg-neutral-200/80 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-800 dark:text-neutral-200 active:scale-[0.99] transition">
							<UIcon name="i-iconamoon-lightning-1-duotone" size="16" aria-hidden="true" />
							<span>ویرایش سریع</span>
						</button>
						<NuxtLink
							:to="localePath(`/admin/products/${prod.id}`)"
							class="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-950 hover:opacity-90 active:scale-[0.99] transition">
							<UIcon name="i-iconamoon-edit-duotone" size="16" aria-hidden="true" />
							<span>ویرایش</span>
						</NuxtLink>
					</div>
				</article>
			</div>

			<!-- Desktop Table View (>= md) -->
			<div
				tabindex="0"
				role="region"
				aria-label="جدول محصولات"
				class="hidden md:block overflow-x-auto bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-2xl shadow-sm">
				<table class="w-full text-right border-collapse">
					<thead>
						<tr class="border-b border-neutral-200/80 dark:border-neutral-800 text-xs font-semibold text-neutral-500 dark:text-neutral-400 bg-neutral-50/80 dark:bg-neutral-800/40">
							<th scope="col" class="py-3.5 px-4">محصول</th>
							<th scope="col" class="py-3.5 px-4 whitespace-nowrap">قیمت</th>
							<th scope="col" class="py-3.5 px-4 whitespace-nowrap">موجودی</th>
							<th scope="col" class="py-3.5 px-4 whitespace-nowrap">وضعیت</th>
							<th scope="col" class="py-3.5 px-4 text-left whitespace-nowrap">عملیات</th>
						</tr>
					</thead>
					<tbody class="divide-y divide-neutral-100 dark:divide-neutral-800 text-sm">
						<tr
							v-for="prod in productsData.items"
							:key="`d-${prod.id}`"
							class="hover:bg-neutral-50/80 dark:hover:bg-neutral-800/40 transition">
							<td class="py-3 px-4">
								<div class="flex items-center gap-3 min-w-[220px]">
									<NuxtLink
										:to="localePath(`/admin/products/${prod.id}`)"
										class="w-11 h-11 aspect-square rounded-xl bg-neutral-100 dark:bg-neutral-800 overflow-hidden shrink-0 flex items-center justify-center border border-neutral-200/60 dark:border-neutral-700/60">
										<img
											v-if="prod.image?.url"
											:src="prod.image.url"
											:alt="prod.name"
											class="w-full h-full object-cover" />
										<UIcon
											v-else
											name="i-iconamoon-file-image-duotone"
											size="20"
											class="text-neutral-400"
											aria-hidden="true" />
									</NuxtLink>
									<div class="min-w-0 space-y-1">
										<div class="flex items-center gap-2 flex-wrap">
											<NuxtLink
												:to="localePath(`/admin/products/${prod.id}`)"
												class="font-semibold text-sm text-neutral-900 dark:text-neutral-100 hover:text-[#1b8356] dark:hover:text-[#40d195] transition line-clamp-1">
												{{ prod.name }}
											</NuxtLink>
											<span
												v-if="prod.type === 'variable'"
												class="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-blue-500/10 text-blue-700 dark:text-blue-300 border border-blue-500/20 whitespace-nowrap tabular-nums">
												متغیر ({{ formatAdminNumber(prod.variation_count || 0) }})
											</span>
										</div>
										<div
											v-if="prod.sku"
											dir="ltr"
											class="text-[11px] text-neutral-400 font-mono text-right truncate tabular-nums">
											SKU: {{ prod.sku }}
										</div>
									</div>
								</div>
							</td>
							<td class="py-3 px-4 font-bold text-xs lg:text-sm text-neutral-900 dark:text-neutral-100 whitespace-nowrap tabular-nums">
								<template v-if="getProductPriceParts(prod).hasPrice">
									<template v-if="getProductPriceParts(prod).min && getProductPriceParts(prod).max">
										<span dir="ltr" class="inline-block tabular-nums">{{ getProductPriceParts(prod).min }}</span>
										<span class="text-xs font-normal text-neutral-500 mx-1">تا</span>
										<span dir="ltr" class="inline-block tabular-nums">{{ getProductPriceParts(prod).max }}</span>
									</template>
									<span v-else dir="ltr" class="inline-block tabular-nums">
										{{ getProductPriceParts(prod).single }}
									</span>
									<span class="text-xs font-normal text-neutral-500 dark:text-neutral-400 mr-1">تومان</span>
								</template>
								<span v-else class="text-xs font-medium text-neutral-400">بدون قیمت</span>
							</td>
							<td class="py-3 px-4 whitespace-nowrap">
								<span
									:class="[
										'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border tabular-nums leading-none',
										getStockBadge(prod).tone === 'instock'
											? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20'
											: getStockBadge(prod).tone === 'lowstock'
												? 'bg-amber-500/10 text-amber-800 dark:text-amber-300 border-amber-500/25'
												: 'bg-red-500/10 text-red-700 dark:text-red-400 border-red-500/20',
									]">
									<span
										class="w-1.5 h-1.5 rounded-full shrink-0"
										:class="
											getStockBadge(prod).tone === 'instock'
												? 'bg-emerald-500'
												: getStockBadge(prod).tone === 'lowstock'
													? 'bg-amber-500'
													: 'bg-red-500'
										"
										aria-hidden="true" />
									<span>{{ getStockBadge(prod).label }}</span>
								</span>
							</td>
							<td class="py-3 px-4 whitespace-nowrap">
								<span
									:class="[
										'inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-semibold border leading-none',
										prod.status === 'publish'
											? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/20'
											: 'bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700',
									]">
									{{ prod.status === "publish" ? "منتشر شده" : "پیش‌نویس" }}
								</span>
							</td>
							<td class="py-3 px-4 whitespace-nowrap">
								<div class="flex items-center justify-end gap-2">
									<button
										type="button"
										@click="quickEditTarget = prod"
										class="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-semibold bg-neutral-100 hover:bg-neutral-200/80 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-800 dark:text-neutral-200 transition">
										<span>ویرایش سریع</span>
									</button>
									<NuxtLink
										:to="localePath(`/admin/products/${prod.id}`)"
										class="inline-flex items-center gap-1.5 min-h-[36px] px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-950 hover:opacity-90 transition">
										<span>ویرایش</span>
									</NuxtLink>
								</div>
							</td>
						</tr>
					</tbody>
				</table>
			</div>

			<!-- Pagination -->
			<nav
				v-if="productsData.total_pages > 1"
				aria-label="صفحه‌بندی محصولات"
				class="flex items-center justify-center gap-2 sm:gap-3 pt-2">
				<button
					type="button"
					:disabled="page <= 1"
					@click="setPage(page - 1)"
					class="inline-flex items-center justify-center gap-1 min-h-[44px] sm:min-h-[38px] min-w-[84px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium bg-white dark:bg-neutral-900 text-neutral-700 dark:text-neutral-200 border border-neutral-200/80 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-800 transition disabled:opacity-40 whitespace-nowrap shadow-sm">
					<UIcon name="i-iconamoon-arrow-right-2" size="16" aria-hidden="true" />
					<span>قبلی</span>
				</button>
				<span class="text-xs sm:text-sm font-medium text-neutral-500 dark:text-neutral-400 px-2 whitespace-nowrap tabular-nums">
					صفحه {{ formatAdminNumber(page) }} از {{ formatAdminNumber(productsData.total_pages) }}
				</span>
				<button
					type="button"
					:disabled="page >= productsData.total_pages"
					@click="setPage(page + 1)"
					class="inline-flex items-center justify-center gap-1 min-h-[44px] sm:min-h-[38px] min-w-[84px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium bg-white dark:bg-neutral-900 text-neutral-700 dark:text-neutral-200 border border-neutral-200/80 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-800 transition disabled:opacity-40 whitespace-nowrap shadow-sm">
					<span>بعدی</span>
					<UIcon name="i-iconamoon-arrow-left-2" size="16" aria-hidden="true" />
				</button>
			</nav>
		</div>

		<!-- Empty State -->
		<div
			v-else-if="!error"
			class="bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-2xl p-8 sm:p-12 text-center space-y-3 shadow-sm">
			<div class="w-12 h-12 rounded-2xl bg-neutral-100 dark:bg-neutral-800 text-neutral-400 flex items-center justify-center mx-auto">
				<UIcon name="i-iconamoon-box-duotone" size="24" aria-hidden="true" />
			</div>
			<div class="space-y-1">
				<p class="text-sm font-bold text-neutral-900 dark:text-neutral-100">
					محصولی یافت نشد
				</p>
				<p class="text-xs sm:text-sm text-neutral-500 dark:text-neutral-400">
					{{
						hasActiveFilters
							? "با فیلترهای انتخاب‌شده کالایی مطابقت نداشت."
							: "هنوز هیچ محصولی در فروشگاه ثبت نشده است."
					}}
				</p>
			</div>
			<div class="pt-1">
				<button
					v-if="hasActiveFilters"
					type="button"
					@click="resetAllFilters"
					class="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[40px] px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-neutral-100 hover:bg-neutral-200/80 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-800 dark:text-neutral-200 transition">
					پاک کردن فیلترها
				</button>
				<NuxtLink
					v-else
					:to="localePath('/admin/products/new')"
					class="inline-flex items-center justify-center gap-2 min-h-[44px] sm:min-h-[40px] px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-[#23a26d] dark:bg-[#40d195] text-white dark:text-neutral-950 hover:brightness-105 transition">
					<UIcon name="i-iconamoon-sign-plus-bold" size="16" aria-hidden="true" />
					<span>{{ $t("admin.products.new_product") }}</span>
				</NuxtLink>
			</div>
		</div>

		<!-- Quick Edit Modal -->
		<AdminProductQuickEditModal
			:product="quickEditTarget"
			:currency="currency"
			@close="quickEditTarget = null"
			@updated="onProductQuickUpdated" />
	</div>
</template>
