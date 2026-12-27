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

const route = useRoute();
const router = useRouter();
const localePath = useLocalePath();
const { adminFetch } = useAdminApi();

const statusFilter = ref((route.query.status || "any").toString());
const search = ref((route.query.search || "").toString());
const page = ref(Number(route.query.page || 1) || 1);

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

const currency = computed(() => ordersData.value?.currency || "IRR");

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
			...(statusFilter.value !== "any" ? { status: statusFilter.value } : {}),
			...(search.value ? { search: search.value } : {}),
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

watch(
	() => route.query,
	(q) => {
		if (isComponentUnmounted || route.path !== initialPath) return;
		const nextStatus = (q.status || "any").toString();
		const nextSearch = (q.search || "").toString();
		const nextPage = Number(q.page || 1) || 1;

		let changed = false;
		if (nextStatus !== statusFilter.value) {
			statusFilter.value = nextStatus;
			changed = true;
		}
		if (nextSearch !== search.value) {
			cancelPendingSearch();
			skipNextSearchWatch = true;
			search.value = nextSearch;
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

function selectStatus(key: string) {
	if (statusFilter.value === key) return;
	statusFilter.value = key;
	triggerFilterReload();
}
</script>

<template>
	<div class="space-y-5">
		<div class="flex flex-wrap items-center justify-between gap-3">
			<div>
				<h1 class="text-xl sm:text-2xl font-bold">{{ $t("admin.orders.title") }}</h1>
				<p class="text-xs text-neutral-500">
					{{ toPersianDigits(ordersData?.total || 0) }} سفارش یافت شد
				</p>
			</div>

			<button
				type="button"
				@click="refresh()"
				class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 transition">
				<UIcon name="i-iconamoon-restart" size="15" />
				<span>بروزرسانی</span>
			</button>
		</div>

		<!-- Status Filter Tabs -->
		<div class="flex items-center gap-2 overflow-x-auto pb-1">
			<button
				v-for="tab in ADMIN_ORDER_STATUS_TABS"
				:key="tab.key"
				type="button"
				@click="selectStatus(tab.key)"
				:class="[
					'px-3.5 py-2 rounded-2xl text-xs font-semibold whitespace-nowrap transition flex items-center gap-1.5 border',
					statusFilter === tab.key
						? 'bg-[#23a26d] dark:bg-[#40d195] text-white dark:text-black border-transparent'
						: 'bg-white dark:bg-neutral-900 border-neutral-200/80 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800',
				]">
				<span>{{ tab.label }}</span>
				<span
					v-if="ordersData?.status_counts?.[tab.key] !== undefined"
					:class="[
						'px-1.5 py-0.5 rounded-full text-[10px]',
						statusFilter === tab.key
							? 'bg-black/20 text-white dark:text-black'
							: 'bg-neutral-100 dark:bg-neutral-800 text-neutral-500',
					]">
					{{ toPersianDigits(ordersData.status_counts[tab.key]) }}
				</span>
			</button>
		</div>

		<!-- Search -->
		<div
			class="bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-3xl p-3.5">
			<div class="relative max-w-lg">
				<input
					v-model="search"
					type="text"
					placeholder="جستجو با شماره سفارش، موبایل (۰۹...)، نام مشتری یا کد رهگیری پستی..."
					class="w-full h-10 pr-9 pl-3 rounded-xl text-xs sm:text-sm bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 outline-none" />
				<UIcon
					name="i-iconamoon-search-bold"
					size="16"
					class="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400" />
			</div>
		</div>

		<!-- Error Banner -->
		<div
			v-if="error"
			class="p-4 sm:p-5 rounded-3xl bg-red-500/10 border border-red-500/20 flex flex-wrap items-center justify-between gap-3">
			<p class="text-xs sm:text-sm font-medium text-red-600 dark:text-red-400">
				خطا در دریافت لیست سفارش‌ها از سرور. لطفاً دوباره تلاش کنید.
			</p>
			<button
				type="button"
				@click="refresh()"
				class="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold transition">
				تلاش مجدد
			</button>
		</div>

		<!-- Loading -->
		<div v-if="pending && !ordersData" class="space-y-3">
			<div
				v-for="i in 5"
				:key="i"
				class="h-24 rounded-3xl bg-neutral-200/70 dark:bg-neutral-800/70 animate-pulse" />
		</div>

		<!-- Orders List -->
		<div
			v-else-if="ordersData?.items?.length"
			class="space-y-3 transition-opacity duration-150"
			:class="{ 'opacity-60 pointer-events-none': pending }">
			<div
				v-if="pending"
				class="flex items-center justify-center gap-2 text-xs text-neutral-500 py-1">
				<UIcon name="i-svg-spinners-90-ring-with-bg" size="15" />
				<span>در حال بروزرسانی سفارش‌ها...</span>
			</div>
			<NuxtLink
				v-for="order in ordersData.items"
				:key="order.id"
				:to="localePath(`/admin/orders/${order.id}`)"
				class="block bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-2xl sm:rounded-3xl p-4 hover:border-[#23a26d]/50 hover:shadow-sm transition">
				<div class="flex flex-wrap items-center justify-between gap-3">
					<div class="space-y-1 min-w-0">
						<div class="flex items-center gap-2.5 flex-wrap">
							<span class="text-base font-bold">
								سفارش #{{ toPersianDigits(order.number) }}
							</span>
							<AdminOrderStatusBadge :status="order.status" />
							<span
								v-if="order.post_tracking_code"
								class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-mono bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
								<UIcon name="i-iconamoon-delivery-fast-duotone" size="13" />
								<span>{{ order.post_tracking_code }}</span>
							</span>
							<span
								v-else-if="order.status === 'processing'"
								class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-amber-500/10 text-amber-700 dark:text-amber-300">
								بدون کد رهگیری
							</span>
						</div>

						<div class="flex flex-wrap items-center gap-3 text-xs text-neutral-500">
							<span class="font-medium text-neutral-800 dark:text-neutral-200">
								{{ order.customer_name || "مشتری مهمان" }}
							</span>
							<span v-if="order.phone" dir="ltr" class="font-mono">
								{{ order.phone }}
							</span>
							<span v-if="order.city || order.state">
								{{ order.state }} — {{ order.city }}
							</span>
							<span>{{ toPersianDigits(order.item_count) }} کالا</span>
							<span>{{ formatJalaliDate(order.date_created) }}</span>
						</div>
					</div>

					<div class="flex items-center gap-3 shrink-0 mr-auto">
						<div class="text-left">
							<div class="text-sm sm:text-base font-bold text-emerald-600 dark:text-emerald-400">
								{{ storePriceToFormattedToman(order.total, currency) }} تومان
							</div>
							<div v-if="order.transaction_id" class="text-[10px] text-neutral-400 font-mono">
								تراکنش: {{ order.transaction_id }}
							</div>
						</div>
						<UIcon name="i-iconamoon-arrow-left-2" size="18" class="text-neutral-400" />
					</div>
				</div>
			</NuxtLink>

			<!-- Pagination -->
			<div
				v-if="ordersData.total_pages > 1"
				class="flex items-center justify-center gap-2 pt-3">
				<button
					type="button"
					:disabled="page <= 1"
					@click="page--"
					class="px-3.5 py-1.5 rounded-xl text-xs font-medium bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 disabled:opacity-40">
					قبلی
				</button>
				<span class="text-xs text-neutral-500 px-2">
					صفحه {{ toPersianDigits(page) }} از {{ toPersianDigits(ordersData.total_pages) }}
				</span>
				<button
					type="button"
					:disabled="page >= ordersData.total_pages"
					@click="page++"
					class="px-3.5 py-1.5 rounded-xl text-xs font-medium bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 disabled:opacity-40">
					بعدی
				</button>
			</div>
		</div>

		<div
			v-else-if="!error"
			class="bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-3xl p-10 text-center">
			<p class="text-sm font-medium text-neutral-500">سفارشی یافت نشد.</p>
		</div>
	</div>
</template>
