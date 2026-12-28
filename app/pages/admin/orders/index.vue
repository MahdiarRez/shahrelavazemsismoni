<script setup lang="ts">
import { formatJalaliDate, toPersianDigits } from "~~/shared/helpers";
import type { AdminOrderSummary } from "~~/shared/types/admin";
import { storePriceToFormattedToman } from "~~/shared/utils/adminCurrency";
import { ADMIN_ORDER_STATUS_TABS } from "~~/shared/utils/adminOrderStatus";

definePageMeta({
	layout: "admin",
	middleware: ["admin-auth"],
});

useSeoMeta({
	title: "مدیریت سفارش‌ها",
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
		status: "any",
		search: "",
	},
	debouncedKeys: ["search"],
});

const statusFilter = filters.status;
const search = filters.search;

const {
	data: ordersData,
	pending,
	error,
	refresh,
} = await useAsyncData<{
	items: AdminOrderSummary[];
	total: number;
	total_pages: number;
	page: number;
	status_counts: Record<string, number>;
	currency: string;
}>(
	"admin-orders",
	() =>
		adminFetch("/api/admin/orders", {
			query: {
				page: page.value,
				per_page: 20,
				status: statusFilter.value || "any",
				search: search.value || undefined,
			},
		}),
	{
		watch: [page],
	},
);

bindReload(() => {
	void refresh();
});

const currency = computed(() => ordersData.value?.currency || "IRR");
const hasActiveFilters = computed(
	() => Boolean(search.value.trim()) || statusFilter.value !== "any",
);

function selectStatus(key: string) {
	if (statusFilter.value === key) return;
	statusFilter.value = key;
}

function resetFilters() {
	search.value = "";
	statusFilter.value = "any";
}
</script>

<template>
	<div class="space-y-4 sm:space-y-6">
		<!-- Page Header -->
		<div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
			<div class="min-w-0">
				<h1 class="text-lg sm:text-2xl font-bold tracking-tight text-balance text-neutral-900 dark:text-neutral-100">
					{{ $t("admin.orders.title") }}
				</h1>
				<p class="text-xs sm:text-sm text-neutral-500 dark:text-neutral-400 mt-0.5 tabular-nums">
					{{ toPersianDigits(ordersData?.total || 0) }} سفارش یافت شد
				</p>
			</div>

			<button
				type="button"
				:disabled="pending"
				@click="refresh()"
				class="inline-flex items-center justify-center gap-2 w-full sm:w-auto min-h-[44px] sm:min-h-[40px] px-4 py-2 rounded-xl text-xs sm:text-sm font-medium bg-white dark:bg-neutral-900 text-neutral-700 dark:text-neutral-200 border border-neutral-200/80 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-800 active:scale-[0.99] transition disabled:opacity-50 shrink-0 shadow-sm">
				<UIcon
					name="i-iconamoon-restart"
					size="16"
					:class="{ 'animate-spin': pending }"
					aria-hidden="true" />
				<span>بروزرسانی</span>
			</button>
		</div>

		<!-- Prominent Full-Width Search & Scrollable Status Filter Pills -->
		<div class="space-y-3">
			<!-- Full-Width Search Bar -->
			<div
				class="bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-2xl p-3 sm:p-4 shadow-sm">
				<div class="relative w-full lg:max-w-xl">
					<input
						v-model="search"
						type="search"
						placeholder="جستجو با شماره سفارش، موبایل (۰۹...)، نام مشتری یا کد رهگیری..."
						aria-label="جستجو در سفارش‌ها"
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
			</div>

			<!-- Horizontally Scrollable One-Tap Status Filter Pills -->
			<div
				class="-mx-4 px-4 sm:mx-0 sm:px-0 overflow-x-auto [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
				role="group"
				aria-label="فیلتر وضعیت سفارش‌ها">
				<div class="flex items-center gap-2 min-w-max py-0.5">
					<button
						v-for="tab in ADMIN_ORDER_STATUS_TABS"
						:key="tab.key"
						type="button"
						:aria-pressed="statusFilter === tab.key"
						@click="selectStatus(tab.key)"
						:class="[
							'inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[36px] px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 border transition',
							statusFilter === tab.key
								? 'bg-[#23a26d] dark:bg-[#40d195] text-white dark:text-neutral-950 border-transparent shadow-sm'
								: 'bg-white dark:bg-neutral-900 border-neutral-200/80 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100/80 dark:hover:bg-neutral-800',
						]">
						<span>{{ tab.label }}</span>
						<span
							v-if="ordersData?.status_counts?.[tab.key] !== undefined"
							:class="[
								'px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums leading-none',
								statusFilter === tab.key
									? 'bg-black/15 text-white dark:text-neutral-950'
									: 'bg-neutral-100 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400',
							]">
							{{ toPersianDigits(ordersData.status_counts[tab.key]) }}
						</span>
					</button>
				</div>
			</div>
		</div>

		<!-- Error Banner -->
		<div
			v-if="error"
			role="alert"
			class="p-4 sm:p-5 rounded-2xl bg-red-500/10 border border-red-500/25 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
			<p class="text-xs sm:text-sm font-medium text-red-700 dark:text-red-400">
				خطا در دریافت لیست سفارش‌ها از سرور. لطفاً دوباره تلاش کنید.
			</p>
			<button
				type="button"
				@click="refresh()"
				class="inline-flex items-center justify-center min-h-[44px] sm:min-h-[38px] px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold transition w-full sm:w-auto shrink-0">
				تلاش مجدد
			</button>
		</div>

		<!-- Loading Skeletons -->
		<div v-if="pending && !ordersData" aria-busy="true" aria-label="در حال بارگذاری سفارش‌ها">
			<!-- Mobile Card Skeletons -->
			<div class="md:hidden space-y-3">
				<div
					v-for="i in 4"
					:key="`m-sk-${i}`"
					class="bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-2xl p-4 space-y-3 shadow-sm">
					<div class="flex items-center justify-between gap-2">
						<div class="h-5 w-24 rounded-md bg-neutral-200/80 dark:bg-neutral-800 animate-pulse" />
						<div class="h-6 w-24 rounded-full bg-neutral-100 dark:bg-neutral-800/70 animate-pulse" />
					</div>
					<div class="space-y-1.5">
						<div class="h-4 w-36 rounded-md bg-neutral-200/70 dark:bg-neutral-800 animate-pulse" />
						<div class="h-3 w-48 rounded-md bg-neutral-100 dark:bg-neutral-800/70 animate-pulse" />
					</div>
					<div class="flex items-center justify-between pt-3 border-t border-neutral-100 dark:border-neutral-800">
						<div class="h-4 w-28 rounded-md bg-neutral-200/80 dark:bg-neutral-800 animate-pulse" />
						<div class="h-4 w-14 rounded-md bg-neutral-100 dark:bg-neutral-800/70 animate-pulse" />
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

		<!-- Orders List -->
		<div
			v-else-if="ordersData?.items?.length"
			class="space-y-4 transition-opacity duration-150"
			:class="{ 'opacity-60 pointer-events-none': pending }">
			<div
				v-if="pending"
				class="flex items-center justify-center gap-2 text-xs text-neutral-500 dark:text-neutral-400 py-1">
				<UIcon name="i-svg-spinners-90-ring-with-bg" size="15" aria-hidden="true" />
				<span>در حال بروزرسانی سفارش‌ها...</span>
			</div>

			<!-- Mobile Card View (< md) -->
			<div class="md:hidden space-y-3">
				<NuxtLink
					v-for="order in ordersData.items"
					:key="`m-${order.id}`"
					:to="localePath(`/admin/orders/${order.id}`)"
					class="block bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-2xl p-4 shadow-sm hover:border-[#23a26d]/50 active:scale-[0.99] transition space-y-3 min-w-0">
					<!-- Row 1: Order #ID + Jalali Date & Status Badge -->
					<div class="flex items-start justify-between gap-2 min-w-0">
						<div class="min-w-0 space-y-0.5">
							<div class="text-sm font-bold text-neutral-900 dark:text-neutral-100 flex items-center gap-1.5">
								<span>سفارش</span>
								<span dir="ltr" class="inline-block tabular-nums">
									#{{ toPersianDigits(order.number) }}
								</span>
							</div>
							<div class="text-[11px] text-neutral-500 dark:text-neutral-400 tabular-nums">
								{{ formatJalaliDate(order.date_created) }}
							</div>
						</div>
						<AdminOrderStatusBadge :status="order.status" />
					</div>

					<!-- Row 2: Customer Name, Phone, Location, Items, Tracking -->
					<div class="space-y-2 text-xs text-neutral-500 dark:text-neutral-400 min-w-0">
						<div class="flex items-center justify-between gap-2 min-w-0">
							<span class="font-semibold text-sm text-neutral-800 dark:text-neutral-200 truncate min-w-0">
								{{ order.customer_name || "مشتری مهمان" }}
							</span>
							<span
								v-if="order.phone"
								dir="ltr"
								class="font-mono tabular-nums text-xs text-neutral-600 dark:text-neutral-300 shrink-0">
								{{ order.phone }}
							</span>
						</div>

						<div class="flex flex-wrap items-center gap-x-2 gap-y-1">
							<span v-if="order.city || order.state" class="truncate max-w-full">
								{{ [order.state, order.city].filter(Boolean).join(" — ") }}
							</span>
							<span v-if="order.city || order.state" aria-hidden="true">•</span>
							<span class="tabular-nums whitespace-nowrap">{{ toPersianDigits(order.item_count) }} کالا</span>
						</div>

						<div v-if="order.post_tracking_code" class="pt-0.5">
							<span
								class="inline-flex items-center gap-1.5 max-w-full px-2.5 py-1 rounded-xl text-[11px] font-mono bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20">
								<UIcon name="i-iconamoon-delivery-fast-duotone" size="14" class="shrink-0" aria-hidden="true" />
								<span dir="ltr" class="truncate tabular-nums">{{ order.post_tracking_code }}</span>
							</span>
						</div>
						<div v-else-if="order.status === 'processing'" class="pt-0.5">
							<span
								class="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-semibold bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/20">
								بدون کد رهگیری
							</span>
						</div>
					</div>

					<!-- Row 3: Prominent Total Price + Tap Affordance -->
					<div class="flex items-center justify-between gap-3 pt-3 border-t border-neutral-100 dark:border-neutral-800 min-w-0">
						<div class="min-w-0">
							<div class="text-sm font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
								<span dir="ltr" class="inline-block tabular-nums">
									{{ storePriceToFormattedToman(order.total, currency) }}
								</span>
								<span class="text-xs font-normal text-neutral-500 dark:text-neutral-400 mr-1">تومان</span>
							</div>
							<div
								v-if="order.transaction_id"
								dir="ltr"
								class="text-[10px] text-neutral-400 font-mono truncate text-right mt-0.5 tabular-nums">
								تراکنش: {{ order.transaction_id }}
							</div>
						</div>

						<span class="inline-flex items-center gap-1 text-xs font-semibold text-neutral-700 dark:text-neutral-200 shrink-0">
							<span>جزئیات</span>
							<UIcon name="i-iconamoon-arrow-left-2" size="16" aria-hidden="true" />
						</span>
					</div>
				</NuxtLink>
			</div>

			<!-- Desktop Table View (>= md) -->
			<div
				tabindex="0"
				role="region"
				aria-label="جدول سفارش‌ها"
				class="hidden md:block overflow-x-auto bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-2xl shadow-sm">
				<table class="w-full text-right border-collapse">
					<thead>
						<tr class="border-b border-neutral-200/80 dark:border-neutral-800 text-xs font-semibold text-neutral-500 dark:text-neutral-400 bg-neutral-50/80 dark:bg-neutral-800/40">
							<th scope="col" class="py-3.5 px-4 whitespace-nowrap">سفارش</th>
							<th scope="col" class="py-3.5 px-4">مشتری</th>
							<th scope="col" class="py-3.5 px-4 whitespace-nowrap">کد رهگیری</th>
							<th scope="col" class="py-3.5 px-4 whitespace-nowrap">وضعیت</th>
							<th scope="col" class="py-3.5 px-4 whitespace-nowrap">مبلغ کل</th>
							<th scope="col" class="py-3.5 px-4 text-left whitespace-nowrap">مشاهده</th>
						</tr>
					</thead>
					<tbody class="divide-y divide-neutral-100 dark:divide-neutral-800 text-sm">
						<tr
							v-for="order in ordersData.items"
							:key="`d-${order.id}`"
							class="hover:bg-neutral-50/80 dark:hover:bg-neutral-800/40 transition">
							<td class="py-3.5 px-4 whitespace-nowrap">
								<NuxtLink
									:to="localePath(`/admin/orders/${order.id}`)"
									class="font-bold text-neutral-900 dark:text-neutral-100 hover:text-[#1b8356] dark:hover:text-[#40d195] transition">
									<span dir="ltr" class="inline-block tabular-nums">
										#{{ toPersianDigits(order.number) }}
									</span>
								</NuxtLink>
								<div class="text-[11px] text-neutral-400 mt-0.5 tabular-nums">
									{{ formatJalaliDate(order.date_created) }} • {{ toPersianDigits(order.item_count) }} کالا
								</div>
							</td>
							<td class="py-3.5 px-4">
								<div class="font-semibold text-neutral-900 dark:text-neutral-100">
									{{ order.customer_name || "مشتری مهمان" }}
								</div>
								<div class="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-neutral-500 mt-0.5">
									<span v-if="order.phone" dir="ltr" class="font-mono tabular-nums">
										{{ order.phone }}
									</span>
									<span v-if="order.city || order.state">
										{{ [order.state, order.city].filter(Boolean).join(" — ") }}
									</span>
								</div>
							</td>
							<td class="py-3.5 px-4">
								<span
									v-if="order.post_tracking_code"
									dir="ltr"
									class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-mono bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20 max-w-[180px] truncate tabular-nums">
									{{ order.post_tracking_code }}
								</span>
								<span
									v-else-if="order.status === 'processing'"
									class="inline-flex px-2.5 py-1 rounded-full text-[11px] font-semibold bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/20 whitespace-nowrap">
									بدون کد رهگیری
								</span>
								<span v-else class="text-xs text-neutral-400">—</span>
							</td>
							<td class="py-3.5 px-4 whitespace-nowrap">
								<AdminOrderStatusBadge :status="order.status" />
							</td>
							<td class="py-3.5 px-4 whitespace-nowrap">
								<div class="font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
									<span dir="ltr" class="inline-block tabular-nums">
										{{ storePriceToFormattedToman(order.total, currency) }}
									</span>
									<span class="text-xs font-normal text-neutral-500 dark:text-neutral-400 mr-1">تومان</span>
								</div>
								<div
									v-if="order.transaction_id"
									dir="ltr"
									class="text-[10px] text-neutral-400 font-mono text-right mt-0.5 tabular-nums">
									{{ order.transaction_id }}
								</div>
							</td>
							<td class="py-3.5 px-4 text-left whitespace-nowrap">
								<NuxtLink
									:to="localePath(`/admin/orders/${order.id}`)"
									class="inline-flex items-center gap-1 min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-semibold bg-neutral-100 hover:bg-neutral-200/80 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-800 dark:text-neutral-200 transition">
									<span>جزئیات</span>
									<UIcon name="i-iconamoon-arrow-left-2" size="15" aria-hidden="true" />
								</NuxtLink>
							</td>
						</tr>
					</tbody>
				</table>
			</div>

			<!-- Pagination -->
			<nav
				v-if="ordersData.total_pages > 1"
				aria-label="صفحه‌بندی سفارش‌ها"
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
					صفحه {{ toPersianDigits(page) }} از {{ toPersianDigits(ordersData.total_pages) }}
				</span>
				<button
					type="button"
					:disabled="page >= ordersData.total_pages"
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
				<UIcon name="i-iconamoon-invoice-duotone" size="24" aria-hidden="true" />
			</div>
			<div class="space-y-1">
				<p class="text-sm font-bold text-neutral-900 dark:text-neutral-100">
					سفارشی یافت نشد
				</p>
				<p class="text-xs sm:text-sm text-neutral-500 dark:text-neutral-400">
					{{
						hasActiveFilters
							? "سفارشی با این فیلتر یا جستجو پیدا نشد."
							: "هنوز سفارشی ثبت نشده است."
					}}
				</p>
			</div>
			<div v-if="hasActiveFilters" class="pt-1">
				<button
					type="button"
					@click="resetFilters"
					class="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[40px] px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-neutral-100 hover:bg-neutral-200/80 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-800 dark:text-neutral-200 transition">
					نمایش همه سفارش‌ها
				</button>
			</div>
		</div>
	</div>
</template>
