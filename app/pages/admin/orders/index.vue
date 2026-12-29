<script setup lang="ts">
import { useClipboard } from "@vueuse/core";
import { push } from "notivue";
import { formatJalaliDate, toPersianDigits } from "~~/shared/helpers";
import type { AdminOrderSummary } from "~~/shared/types/admin";
import {
	formatAdminNumber,
	storePriceToFormattedToman,
} from "~~/shared/utils/adminCurrency";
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
const { copy, isSupported: isClipboardSupported } = useClipboard({ legacy: true });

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

const STATUS_DOT_MAP: Record<string, string> = {
	any: "bg-neutral-400",
	processing: "bg-blue-500",
	completed: "bg-emerald-500",
	"on-hold": "bg-amber-500",
	pending: "bg-neutral-500",
	cancelled: "bg-red-500",
	refunded: "bg-purple-500",
	failed: "bg-red-500",
};

const summaryBuckets = computed(() => {
	const counts = ordersData.value?.status_counts || {};
	return [
		{
			key: "processing",
			label: "آماده ارسال",
			count: counts.processing ?? 0,
			icon: "i-iconamoon-box-duotone",
			iconClass: "bg-blue-500/10 text-blue-600 dark:text-blue-400",
			activeRing: "border-blue-500/50 ring-2 ring-blue-500/15",
			valueClass: "text-blue-700 dark:text-blue-300",
		},
		{
			key: "on-hold",
			label: "در انتظار بررسی",
			count: counts["on-hold"] ?? 0,
			icon: "i-iconamoon-clock-duotone",
			iconClass: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
			activeRing: "border-amber-500/50 ring-2 ring-amber-500/15",
			valueClass: "text-amber-700 dark:text-amber-300",
		},
		{
			key: "completed",
			label: "تکمیل‌شده",
			count: counts.completed ?? 0,
			icon: "i-iconamoon-check-circle-1-duotone",
			iconClass: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
			activeRing: "border-emerald-500/50 ring-2 ring-emerald-500/15",
			valueClass: "text-emerald-700 dark:text-emerald-300",
		},
		{
			key: "any",
			label: "کل سفارش‌ها",
			count: counts.any ?? ordersData.value?.total ?? 0,
			icon: "i-iconamoon-invoice-duotone",
			iconClass: "bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300",
			activeRing: "border-[#23a26d]/50 ring-2 ring-[#23a26d]/15",
			valueClass: "text-neutral-900 dark:text-neutral-100",
		},
	];
});

const pageRangeText = computed(() => {
	const total = ordersData.value?.total || 0;
	const itemsLen = ordersData.value?.items?.length || 0;
	if (!total || !itemsLen) return "";
	const start = (page.value - 1) * 20 + 1;
	const end = Math.min(start + itemsLen - 1, total);
	return `نمایش ${formatAdminNumber(start)} تا ${formatAdminNumber(end)} از ${formatAdminNumber(total)} سفارش`;
});

const copiedKey = ref<string | null>(null);
let copiedTimer: ReturnType<typeof setTimeout> | null = null;

onBeforeUnmount(() => {
	if (copiedTimer) clearTimeout(copiedTimer);
});

async function copyQuick(value: string, label: string, key: string) {
	if (!value) return;
	if (!isClipboardSupported.value) {
		push.error("مرورگر شما از کپی خودکار پشتیبانی نمی‌کند");
		return;
	}
	try {
		await copy(value);
		push.success(`${label} کپی شد`);
		copiedKey.value = key;
		if (copiedTimer) clearTimeout(copiedTimer);
		copiedTimer = setTimeout(() => {
			if (copiedKey.value === key) copiedKey.value = null;
		}, 1800);
	} catch {
		push.error("کپی انجام نشد");
	}
}

function getCustomerInitial(name: string): string {
	const trimmed = (name || "").trim();
	return trimmed ? trimmed.charAt(0) : "م";
}

function needsTrackingCode(order: AdminOrderSummary): boolean {
	return order.status === "processing" && !order.post_tracking_code;
}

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
		<header class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
			<div class="min-w-0">
				<h1 class="text-lg sm:text-2xl font-bold tracking-tight text-balance text-neutral-900 dark:text-neutral-100">
					{{ $t("admin.orders.title") }}
				</h1>
				<p class="text-xs sm:text-sm text-neutral-500 dark:text-neutral-400 mt-0.5 tabular-nums">
					{{ formatAdminNumber(ordersData?.total || 0) }} سفارش
					<span v-if="hasActiveFilters" class="text-[#1b8356] dark:text-[#40d195] font-medium">
						(فیلترشده)
					</span>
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
		</header>

		<!-- Quick Fulfillment Summary Strip (Interactive 1-Tap Buckets) -->
		<section
			v-if="ordersData"
			aria-label="خلاصه وضعیت سفارش‌ها"
			class="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
			<button
				v-for="bucket in summaryBuckets"
				:key="bucket.key"
				type="button"
				:aria-pressed="statusFilter === bucket.key"
				@click="selectStatus(bucket.key)"
				:class="[
					'text-right bg-white dark:bg-neutral-900 border rounded-2xl p-3.5 sm:p-4 shadow-sm transition active:scale-[0.99] min-w-0 flex items-center justify-between gap-2.5',
					statusFilter === bucket.key
						? bucket.activeRing
						: 'border-neutral-200/80 dark:border-neutral-800 hover:border-neutral-300 dark:hover:border-neutral-700',
				]">
				<div class="min-w-0 space-y-1">
					<div class="text-[11px] sm:text-xs font-medium text-neutral-500 dark:text-neutral-400 truncate">
						{{ bucket.label }}
					</div>
					<div :class="['text-lg sm:text-2xl font-bold tabular-nums leading-none', bucket.valueClass]">
						<span dir="ltr" class="inline-block tabular-nums">
							{{ formatAdminNumber(bucket.count) }}
						</span>
					</div>
				</div>
				<span
					:class="[
						'w-9 h-9 rounded-xl flex items-center justify-center shrink-0',
						bucket.iconClass,
					]">
					<UIcon :name="bucket.icon" size="19" aria-hidden="true" />
				</span>
			</button>
		</section>

		<!-- Unified Search & Status Filter Toolbar -->
		<section
			aria-label="جستجو و فیلتر سفارش‌ها"
			class="relative bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-2xl shadow-sm overflow-hidden">
			<!-- Search Row -->
			<div class="p-3 sm:p-4 flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-3">
				<div class="relative flex-1 min-w-0">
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

				<button
					v-if="hasActiveFilters"
					type="button"
					@click="resetFilters"
					class="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold text-neutral-700 dark:text-neutral-200 bg-neutral-100 hover:bg-neutral-200/80 dark:bg-neutral-800 dark:hover:bg-neutral-700 transition shrink-0">
					<UIcon name="i-iconamoon-close-bold" size="13" aria-hidden="true" />
					<span>پاک کردن فیلترها</span>
				</button>
			</div>

			<!-- Horizontally Scrollable Status Filter Pills -->
			<div
				class="border-t border-neutral-100 dark:border-neutral-800 px-3 sm:px-4 py-2.5 overflow-x-auto [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
				role="group"
				aria-label="فیلتر وضعیت سفارش‌ها">
				<div class="flex items-center gap-1.5 sm:gap-2 min-w-max">
					<button
						v-for="tab in ADMIN_ORDER_STATUS_TABS"
						:key="tab.key"
						type="button"
						:aria-pressed="statusFilter === tab.key"
						@click="selectStatus(tab.key)"
						:class="[
							'inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[34px] px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 border transition',
							statusFilter === tab.key
								? 'bg-[#23a26d] dark:bg-[#40d195] text-white dark:text-neutral-950 border-transparent shadow-sm'
								: 'bg-neutral-50/80 dark:bg-neutral-800/50 border-neutral-200/70 dark:border-neutral-700/70 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800',
						]">
						<span
							:class="[
								'w-1.5 h-1.5 rounded-full shrink-0',
								statusFilter === tab.key
									? 'bg-white dark:bg-neutral-950'
									: STATUS_DOT_MAP[tab.key] || 'bg-neutral-400',
							]"
							aria-hidden="true" />
						<span>{{ tab.label }}</span>
						<span
							v-if="ordersData?.status_counts?.[tab.key] !== undefined"
							:class="[
								'px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums leading-none',
								statusFilter === tab.key
									? 'bg-black/15 text-white dark:text-neutral-950'
									: 'bg-white dark:bg-neutral-900 text-neutral-500 dark:text-neutral-400 border border-neutral-200/60 dark:border-neutral-700/60',
							]">
							{{ formatAdminNumber(ordersData.status_counts[tab.key]) }}
						</span>
					</button>
				</div>
			</div>

			<!-- Subtle Non-Shifting Refresh Bar -->
			<div
				v-if="pending && ordersData"
				class="absolute inset-x-0 bottom-0 h-0.5 bg-[#23a26d]/20 overflow-hidden"
				aria-hidden="true">
				<div class="h-full w-1/2 bg-[#23a26d] dark:bg-[#40d195] animate-pulse rounded-full" />
			</div>
		</section>

		<!-- Error Banner -->
		<div
			v-if="error"
			role="alert"
			class="p-4 sm:p-5 rounded-2xl bg-red-500/10 border border-red-500/25 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
			<div class="flex items-center gap-2.5 min-w-0">
				<UIcon name="i-iconamoon-attention-circle-duotone" size="20" class="text-red-600 dark:text-red-400 shrink-0" aria-hidden="true" />
				<p class="text-xs sm:text-sm font-medium text-red-700 dark:text-red-400">
					خطا در دریافت لیست سفارش‌ها از سرور. لطفاً دوباره تلاش کنید.
				</p>
			</div>
			<button
				type="button"
				@click="refresh()"
				class="inline-flex items-center justify-center min-h-[44px] sm:min-h-[38px] px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold transition w-full sm:w-auto shrink-0">
				تلاش مجدد
			</button>
		</div>

		<!-- Loading Skeletons -->
		<div v-if="pending && !ordersData" class="space-y-4" aria-busy="true" aria-label="در حال بارگذاری سفارش‌ها">
			<div class="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
				<div
					v-for="i in 4"
					:key="`sum-sk-${i}`"
					class="h-20 rounded-2xl bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 p-4 animate-pulse shadow-sm" />
			</div>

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
					<div class="flex items-center gap-2.5">
						<div class="w-9 h-9 rounded-xl bg-neutral-100 dark:bg-neutral-800 animate-pulse shrink-0" />
						<div class="space-y-1.5 flex-1">
							<div class="h-4 w-36 rounded-md bg-neutral-200/70 dark:bg-neutral-800 animate-pulse" />
							<div class="h-3 w-48 rounded-md bg-neutral-100 dark:bg-neutral-800/70 animate-pulse" />
						</div>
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
			:class="{ 'opacity-65': pending }">
			<!-- Mobile Card View (< md) -->
			<div class="md:hidden space-y-3">
				<article
					v-for="order in ordersData.items"
					:key="`m-${order.id}`"
					:class="[
						'relative bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-2xl p-4 shadow-sm hover:border-[#23a26d]/40 transition space-y-3 min-w-0',
						needsTrackingCode(order) ? 'border-r-[3px] border-r-amber-500 dark:border-r-amber-400' : '',
					]">
					<!-- Row 1: Order #ID (stretched link) + Jalali Date & Status Badge -->
					<div class="flex items-start justify-between gap-2 min-w-0">
						<div class="min-w-0 space-y-0.5">
							<NuxtLink
								:to="localePath(`/admin/orders/${order.id}`)"
								class="inline-flex items-center gap-1.5 text-sm font-bold text-neutral-900 dark:text-neutral-100 after:absolute after:inset-0 focus:outline-none">
								<span>سفارش</span>
								<span dir="ltr" class="inline-block tabular-nums">
									#{{ toPersianDigits(order.number) }}
								</span>
							</NuxtLink>
							<div class="text-[11px] text-neutral-500 dark:text-neutral-400 tabular-nums">
								{{ formatJalaliDate(order.date_created) }}
							</div>
						</div>
						<AdminOrderStatusBadge :status="order.status" />
					</div>

					<!-- Row 2: Customer Identity + Location + Item Count -->
					<div class="flex items-center gap-2.5 min-w-0">
						<div
							class="w-9 h-9 rounded-xl bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200 text-xs font-bold flex items-center justify-center shrink-0 border border-neutral-200/60 dark:border-neutral-700/60"
							aria-hidden="true">
							{{ getCustomerInitial(order.customer_name) }}
						</div>
						<div class="min-w-0 flex-1 space-y-0.5">
							<div class="text-sm font-semibold text-neutral-900 dark:text-neutral-100 truncate">
								{{ order.customer_name || "مشتری مهمان" }}
							</div>
							<div class="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-neutral-500 dark:text-neutral-400">
								<span v-if="order.city || order.state" class="inline-flex items-center gap-1 truncate max-w-full">
									<UIcon name="i-iconamoon-location-pin-duotone" size="13" class="shrink-0 text-neutral-400" aria-hidden="true" />
									<span class="truncate">{{ [order.state, order.city].filter(Boolean).join(" — ") }}</span>
								</span>
								<span class="inline-flex items-center gap-1 tabular-nums whitespace-nowrap">
									<UIcon name="i-iconamoon-shopping-bag-duotone" size="13" class="shrink-0 text-neutral-400" aria-hidden="true" />
									<span>{{ formatAdminNumber(order.item_count) }} کالا</span>
								</span>
							</div>
						</div>
					</div>

					<!-- Row 3: Quick Fulfillment & Contact Pills (above stretched link) -->
					<div
						v-if="order.post_tracking_code || needsTrackingCode(order) || order.phone"
						class="relative z-10 flex flex-wrap items-center gap-2">
						<!-- Copyable Tracking Code -->
						<button
							v-if="order.post_tracking_code"
							type="button"
							@click="copyQuick(order.post_tracking_code, 'کد رهگیری', `m-tr-${order.id}`)"
							class="inline-flex items-center gap-1.5 max-w-full min-h-[36px] px-2.5 py-1 rounded-xl text-[11px] font-mono bg-emerald-500/10 hover:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20 transition">
							<UIcon
								:name="copiedKey === `m-tr-${order.id}` ? 'i-iconamoon-check-bold' : 'i-iconamoon-delivery-fast-duotone'"
								size="14"
								class="shrink-0"
								aria-hidden="true" />
							<span dir="ltr" class="truncate tabular-nums">
								{{ copiedKey === `m-tr-${order.id}` ? "کپی شد" : order.post_tracking_code }}
							</span>
						</button>

						<!-- Action Needed Indicator -->
						<span
							v-else-if="needsTrackingCode(order)"
							class="inline-flex items-center gap-1.5 min-h-[36px] px-2.5 py-1 rounded-xl text-[11px] font-semibold bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/20">
							<UIcon name="i-iconamoon-attention-circle-duotone" size="14" class="shrink-0" aria-hidden="true" />
							<span>نیاز به ثبت کد رهگیری</span>
						</span>

						<!-- Direct Call Pill -->
						<a
							v-if="order.phone"
							:href="`tel:${order.phone}`"
							class="inline-flex items-center gap-1.5 min-h-[36px] px-2.5 py-1 rounded-xl text-[11px] font-mono tabular-nums bg-neutral-100 hover:bg-neutral-200/80 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-200 transition">
							<UIcon name="i-iconamoon-phone-duotone" size="13" class="text-[#23a26d] dark:text-[#40d195] shrink-0" aria-hidden="true" />
							<span dir="ltr">{{ order.phone }}</span>
						</a>
					</div>

					<!-- Row 4: Total Price & Detail Affordance -->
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
				</article>
			</div>

			<!-- Desktop Table View (>= md) -->
			<div
				class="hidden md:block bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-2xl shadow-sm overflow-hidden">
				<div
					tabindex="0"
					role="region"
					aria-label="جدول سفارش‌ها"
					class="overflow-x-auto">
					<table class="w-full text-right border-collapse">
						<thead>
							<tr class="border-b border-neutral-200/80 dark:border-neutral-800 text-xs font-semibold text-neutral-500 dark:text-neutral-400 bg-neutral-50/80 dark:bg-neutral-800/40">
								<th scope="col" class="py-3.5 px-4 whitespace-nowrap">سفارش</th>
								<th scope="col" class="py-3.5 px-4">مشتری و مقصد</th>
								<th scope="col" class="py-3.5 px-4 whitespace-nowrap">ارسال / رهگیری</th>
								<th scope="col" class="py-3.5 px-4 whitespace-nowrap">وضعیت</th>
								<th scope="col" class="py-3.5 px-4 whitespace-nowrap">مبلغ کل</th>
								<th scope="col" class="py-3.5 px-4 text-left whitespace-nowrap">عملیات</th>
							</tr>
						</thead>
						<tbody class="divide-y divide-neutral-100 dark:divide-neutral-800 text-sm">
							<tr
								v-for="order in ordersData.items"
								:key="`d-${order.id}`"
								:class="[
									'group hover:bg-neutral-50/90 dark:hover:bg-neutral-800/40 transition',
									needsTrackingCode(order) ? 'bg-amber-500/[0.025]' : '',
								]">
								<td class="py-3.5 px-4 whitespace-nowrap">
									<NuxtLink
										:to="localePath(`/admin/orders/${order.id}`)"
										class="font-bold text-neutral-900 dark:text-neutral-100 hover:text-[#1b8356] dark:hover:text-[#40d195] transition">
										<span dir="ltr" class="inline-block tabular-nums">
											#{{ toPersianDigits(order.number) }}
										</span>
									</NuxtLink>
									<div class="text-[11px] text-neutral-400 mt-0.5 tabular-nums flex items-center gap-1.5">
										<span>{{ formatJalaliDate(order.date_created) }}</span>
										<span aria-hidden="true">•</span>
										<span>{{ formatAdminNumber(order.item_count) }} کالا</span>
									</div>
								</td>

								<td class="py-3.5 px-4">
									<div class="flex items-center gap-2.5 min-w-[200px]">
										<div
											class="w-9 h-9 rounded-xl bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200 text-xs font-bold flex items-center justify-center shrink-0 border border-neutral-200/60 dark:border-neutral-700/60"
											aria-hidden="true">
											{{ getCustomerInitial(order.customer_name) }}
										</div>
										<div class="min-w-0">
											<div class="font-semibold text-neutral-900 dark:text-neutral-100 truncate">
												{{ order.customer_name || "مشتری مهمان" }}
											</div>
											<div class="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
												<button
													v-if="order.phone"
													type="button"
													title="کپی شماره تماس"
													@click="copyQuick(order.phone, 'شماره تماس', `d-ph-${order.id}`)"
													class="inline-flex items-center gap-1 font-mono tabular-nums hover:text-[#1b8356] dark:hover:text-[#40d195] transition">
													<span dir="ltr">{{ order.phone }}</span>
													<UIcon
														v-if="copiedKey === `d-ph-${order.id}`"
														name="i-iconamoon-check-bold"
														size="12"
														class="text-emerald-500"
														aria-hidden="true" />
												</button>
												<span v-if="order.city || order.state" class="truncate max-w-[180px]">
													{{ [order.state, order.city].filter(Boolean).join(" — ") }}
												</span>
											</div>
										</div>
									</div>
								</td>

								<td class="py-3.5 px-4">
									<button
										v-if="order.post_tracking_code"
										type="button"
										title="کپی کد رهگیری"
										@click="copyQuick(order.post_tracking_code, 'کد رهگیری', `d-tr-${order.id}`)"
										class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-mono bg-emerald-500/10 hover:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20 max-w-[190px] transition">
										<UIcon
											:name="copiedKey === `d-tr-${order.id}` ? 'i-iconamoon-check-bold' : 'i-iconamoon-copy-duotone'"
											size="13"
											class="shrink-0"
											aria-hidden="true" />
										<span dir="ltr" class="truncate tabular-nums">
											{{ copiedKey === `d-tr-${order.id}` ? "کپی شد" : order.post_tracking_code }}
										</span>
									</button>
									<NuxtLink
										v-else-if="needsTrackingCode(order)"
										:to="localePath(`/admin/orders/${order.id}`)"
										class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-amber-500/10 hover:bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/20 whitespace-nowrap transition">
										<UIcon name="i-iconamoon-attention-circle-duotone" size="13" aria-hidden="true" />
										<span>ثبت کد رهگیری</span>
									</NuxtLink>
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

				<!-- Desktop Table Footer Summary + Pagination -->
				<div
					v-if="pageRangeText"
					class="border-t border-neutral-100 dark:border-neutral-800 bg-neutral-50/60 dark:bg-neutral-800/30 px-4 py-3 flex items-center justify-between gap-3">
					<span class="text-xs font-medium text-neutral-500 dark:text-neutral-400 tabular-nums">
						{{ pageRangeText }}
					</span>

					<nav
						v-if="ordersData.total_pages > 1"
						aria-label="صفحه‌بندی جدول سفارش‌ها"
						class="flex items-center gap-2">
						<button
							type="button"
							:disabled="page <= 1"
							@click="setPage(page - 1)"
							class="inline-flex items-center justify-center gap-1 min-h-[36px] px-3 rounded-xl text-xs font-semibold bg-white dark:bg-neutral-900 text-neutral-700 dark:text-neutral-200 border border-neutral-200/80 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-800 transition disabled:opacity-40 whitespace-nowrap">
							<UIcon name="i-iconamoon-arrow-right-2" size="15" aria-hidden="true" />
							<span>قبلی</span>
						</button>
						<span class="text-xs font-medium text-neutral-500 dark:text-neutral-400 px-1.5 whitespace-nowrap tabular-nums">
							صفحه {{ formatAdminNumber(page) }} از {{ formatAdminNumber(ordersData.total_pages) }}
						</span>
						<button
							type="button"
							:disabled="page >= ordersData.total_pages"
							@click="setPage(page + 1)"
							class="inline-flex items-center justify-center gap-1 min-h-[36px] px-3 rounded-xl text-xs font-semibold bg-white dark:bg-neutral-900 text-neutral-700 dark:text-neutral-200 border border-neutral-200/80 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-800 transition disabled:opacity-40 whitespace-nowrap">
							<span>بعدی</span>
							<UIcon name="i-iconamoon-arrow-left-2" size="15" aria-hidden="true" />
						</button>
					</nav>
				</div>
			</div>

			<!-- Mobile Pagination -->
			<nav
				v-if="ordersData.total_pages > 1"
				aria-label="صفحه‌بندی سفارش‌ها"
				class="md:hidden flex items-center justify-center gap-2 pt-2">
				<button
					type="button"
					:disabled="page <= 1"
					@click="setPage(page - 1)"
					class="inline-flex items-center justify-center gap-1 min-h-[44px] min-w-[84px] px-3.5 py-2 rounded-xl text-xs font-semibold bg-white dark:bg-neutral-900 text-neutral-700 dark:text-neutral-200 border border-neutral-200/80 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-800 transition disabled:opacity-40 whitespace-nowrap shadow-sm">
					<UIcon name="i-iconamoon-arrow-right-2" size="16" aria-hidden="true" />
					<span>قبلی</span>
				</button>
				<span class="text-xs font-medium text-neutral-500 dark:text-neutral-400 px-2 whitespace-nowrap tabular-nums">
					صفحه {{ formatAdminNumber(page) }} از {{ formatAdminNumber(ordersData.total_pages) }}
				</span>
				<button
					type="button"
					:disabled="page >= ordersData.total_pages"
					@click="setPage(page + 1)"
					class="inline-flex items-center justify-center gap-1 min-h-[44px] min-w-[84px] px-3.5 py-2 rounded-xl text-xs font-semibold bg-white dark:bg-neutral-900 text-neutral-700 dark:text-neutral-200 border border-neutral-200/80 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-800 transition disabled:opacity-40 whitespace-nowrap shadow-sm">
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
