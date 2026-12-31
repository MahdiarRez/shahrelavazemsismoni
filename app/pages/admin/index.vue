<script setup lang="ts">
import { formatJalaliDate, toPersianDigits } from "~~/shared/helpers";
import type { AdminDashboardResponse } from "~~/shared/types/admin";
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
	title: "داشبورد مدیریت",
	robots: "noindex, nofollow",
});

const { adminFetch } = useAdminApi();
const localePath = useLocalePath();

const {
	data,
	pending,
	error,
	refresh,
} = await useAsyncData<AdminDashboardResponse>("admin-dashboard", () =>
	adminFetch<AdminDashboardResponse>("/api/admin/dashboard"),
);

const currency = computed(() => data.value?.currency || "IRR");
</script>

<template>
	<div class="space-y-4 sm:space-y-6">
		<!-- Page Header -->
		<div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
			<div class="min-w-0">
				<h1 class="text-lg sm:text-2xl font-bold tracking-tight text-balance text-neutral-900 dark:text-neutral-100">
					{{ $t("admin.dashboard.title") }}
				</h1>
				<p class="text-xs sm:text-sm text-neutral-500 dark:text-neutral-400 mt-0.5">
					{{ $t("admin.dashboard.subtitle") }}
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

		<!-- Loading Skeletons -->
		<div v-if="pending && !data" class="space-y-4 sm:space-y-6" aria-busy="true" aria-label="در حال بارگذاری داشبورد">
			<div class="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
				<div
					v-for="i in 4"
					:key="`kpi-sk-${i}`"
					class="bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-2xl p-3.5 sm:p-5 space-y-3 shadow-sm">
					<div class="flex items-center justify-between gap-2">
						<div class="h-3.5 w-20 rounded-md bg-neutral-200/80 dark:bg-neutral-800 animate-pulse" />
						<div class="w-8 h-8 rounded-xl bg-neutral-200/80 dark:bg-neutral-800 animate-pulse shrink-0" />
					</div>
					<div class="h-7 w-24 rounded-lg bg-neutral-200/80 dark:bg-neutral-800 animate-pulse" />
					<div class="h-3 w-28 rounded-md bg-neutral-100 dark:bg-neutral-800/70 animate-pulse" />
				</div>
			</div>

			<div class="grid grid-cols-1 xl:grid-cols-12 gap-4 sm:gap-6">
				<div class="xl:col-span-7 bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-2xl p-4 sm:p-5 space-y-3 shadow-sm">
					<div class="h-5 w-32 rounded-md bg-neutral-200/80 dark:bg-neutral-800 animate-pulse" />
					<div
						v-for="i in 4"
						:key="`ord-sk-${i}`"
						class="h-16 rounded-xl bg-neutral-100 dark:bg-neutral-800/60 animate-pulse" />
				</div>
				<div class="xl:col-span-5 bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-2xl p-4 sm:p-5 space-y-3 shadow-sm">
					<div class="h-5 w-40 rounded-md bg-neutral-200/80 dark:bg-neutral-800 animate-pulse" />
					<div
						v-for="i in 4"
						:key="`prod-sk-${i}`"
						class="h-16 rounded-xl bg-neutral-100 dark:bg-neutral-800/60 animate-pulse" />
				</div>
			</div>
		</div>

		<!-- Error State -->
		<div
			v-else-if="error && !data"
			role="alert"
			class="bg-white dark:bg-neutral-900 border border-red-500/25 rounded-2xl p-6 text-center space-y-3 shadow-sm">
			<div class="w-11 h-11 rounded-2xl bg-red-500/10 text-red-600 dark:text-red-400 flex items-center justify-center mx-auto">
				<UIcon name="i-iconamoon-attention-circle-duotone" size="24" aria-hidden="true" />
			</div>
			<p class="text-sm font-semibold text-red-600 dark:text-red-400">
				خطا در دریافت اطلاعات داشبورد از وردپرس
			</p>
			<button
				type="button"
				@click="refresh()"
				class="inline-flex items-center justify-center min-h-[44px] sm:min-h-[40px] px-5 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs sm:text-sm font-semibold transition">
				تلاش مجدد
			</button>
		</div>

		<!-- Dashboard Content -->
		<template v-else-if="data">
			<!-- KPI Grid (2 cols mobile, 4 cols desktop) -->
			<section aria-label="شاخص‌های کلیدی فروش" class="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
				<!-- Processing Orders -->
				<NuxtLink
					:to="localePath('/admin/orders?status=processing')"
					class="group bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-2xl p-3.5 sm:p-5 shadow-sm hover:border-blue-500/40 active:scale-[0.99] transition flex flex-col justify-between min-w-0">
					<div class="flex items-start justify-between gap-2">
						<span class="text-[11px] sm:text-xs font-medium text-neutral-500 dark:text-neutral-400 leading-snug min-w-0">
							آماده ارسال
						</span>
						<span class="w-8 h-8 rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
							<UIcon name="i-iconamoon-box-duotone" size="18" aria-hidden="true" />
						</span>
					</div>

					<div class="mt-3">
						<div class="text-xl sm:text-2xl font-bold text-neutral-900 dark:text-neutral-100 tabular-nums leading-tight">
							<span dir="ltr" class="inline-block tabular-nums">
								{{ formatAdminNumber(data.kpis.processingOrders) }}
							</span>
						</div>
						<div class="inline-flex items-center gap-1 text-[11px] sm:text-xs font-semibold text-blue-600 dark:text-blue-400 mt-1.5">
							<span>ثبت کد رهگیری</span>
							<UIcon name="i-iconamoon-arrow-left-2" size="14" class="shrink-0" aria-hidden="true" />
						</div>
					</div>
				</NuxtLink>

				<!-- Today's Revenue -->
				<div
					class="bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-2xl p-3.5 sm:p-5 shadow-sm flex flex-col justify-between min-w-0">
					<div class="flex items-start justify-between gap-2">
						<span class="text-[11px] sm:text-xs font-medium text-neutral-500 dark:text-neutral-400 leading-snug min-w-0">
							فروش امروز
						</span>
						<span class="w-8 h-8 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
							<UIcon name="i-iconamoon-trend-up-bold" size="17" aria-hidden="true" />
						</span>
					</div>

					<div class="mt-3">
						<div class="flex flex-wrap items-baseline gap-x-1 gap-y-0.5 leading-tight">
							<span
								dir="ltr"
								class="inline-block text-base sm:text-2xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums break-words">
								{{ storePriceToFormattedToman(data.kpis.todayRevenue, currency) }}
							</span>
							<span class="text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
								تومان
							</span>
						</div>
						<div class="text-[11px] sm:text-xs text-neutral-500 dark:text-neutral-400 mt-1.5 tabular-nums">
							{{ formatAdminNumber(data.kpis.todayPaidCount) }} سفارش پرداخت‌شده
						</div>
					</div>
				</div>

				<!-- 30-Day Revenue -->
				<div
					class="bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-2xl p-3.5 sm:p-5 shadow-sm flex flex-col justify-between min-w-0">
					<div class="flex items-start justify-between gap-2">
						<span class="text-[11px] sm:text-xs font-medium text-neutral-500 dark:text-neutral-400 leading-snug min-w-0">
							فروش ۳۰ روزه
						</span>
						<span class="w-8 h-8 rounded-xl bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 flex items-center justify-center shrink-0">
							<UIcon name="i-iconamoon-calendar-1-duotone" size="18" aria-hidden="true" />
						</span>
					</div>

					<div class="mt-3">
						<div class="flex flex-wrap items-baseline gap-x-1 gap-y-0.5 leading-tight">
							<span
								dir="ltr"
								class="inline-block text-base sm:text-2xl font-bold text-neutral-900 dark:text-neutral-100 tabular-nums break-words">
								{{ storePriceToFormattedToman(data.kpis.monthRevenue, currency) }}
							</span>
							<span class="text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
								تومان
							</span>
						</div>
						<div class="text-[11px] sm:text-xs text-neutral-500 dark:text-neutral-400 mt-1.5 tabular-nums">
							{{ formatAdminNumber(data.kpis.monthOrdersCount) }} سفارش موفق
						</div>
					</div>
				</div>

				<!-- Products / Out of Stock -->
				<NuxtLink
					:to="localePath('/admin/products?stock_status=outofstock')"
					class="group bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-2xl p-3.5 sm:p-5 shadow-sm hover:border-amber-500/40 active:scale-[0.99] transition flex flex-col justify-between min-w-0">
					<div class="flex items-start justify-between gap-2">
						<span class="text-[11px] sm:text-xs font-medium text-neutral-500 dark:text-neutral-400 leading-snug min-w-0">
							کالاهای فعال
						</span>
						<span class="w-8 h-8 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
							<UIcon name="i-iconamoon-attention-circle-duotone" size="18" aria-hidden="true" />
						</span>
					</div>

					<div class="mt-3">
						<div class="text-xl sm:text-2xl font-bold text-neutral-900 dark:text-neutral-100 tabular-nums leading-tight">
							<span dir="ltr" class="inline-block tabular-nums">
								{{ formatAdminNumber(data.kpis.publishedProducts) }}
							</span>
						</div>
						<div class="inline-flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] sm:text-xs font-semibold text-amber-600 dark:text-amber-400 mt-1.5 tabular-nums">
							<span>{{ formatAdminNumber(data.kpis.outOfStockCount) }} ناموجود</span>
							<span v-if="data.kpis.lowStockCount" class="text-neutral-300 dark:text-neutral-700">·</span>
							<span v-if="data.kpis.lowStockCount">
								{{ formatAdminNumber(data.kpis.lowStockCount) }} کم‌موجود
							</span>
							<UIcon name="i-iconamoon-arrow-left-2" size="14" class="shrink-0" aria-hidden="true" />
						</div>
					</div>
				</NuxtLink>
			</section>

			<!-- Recent Orders & Attention Products -->
			<div class="grid grid-cols-1 xl:grid-cols-12 gap-4 sm:gap-6">
				<!-- Recent Orders -->
				<section
					class="xl:col-span-7 bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-2xl p-4 sm:p-5 shadow-sm space-y-3 min-w-0">
					<div class="flex items-center justify-between gap-2">
						<h2 class="text-sm sm:text-base font-bold text-neutral-900 dark:text-neutral-100">
							آخرین سفارش‌ها
						</h2>
						<NuxtLink
							:to="localePath('/admin/orders')"
							class="inline-flex items-center gap-1 min-h-[44px] sm:min-h-[36px] px-2 -ml-2 rounded-xl text-xs font-semibold text-[#1b8356] dark:text-[#40d195] hover:bg-[#23a26d]/10 transition shrink-0">
							<span>مشاهده همه</span>
							<UIcon name="i-iconamoon-arrow-left-2" size="15" aria-hidden="true" />
						</NuxtLink>
					</div>

					<div v-if="data.recentOrders.length" class="divide-y divide-neutral-100 dark:divide-neutral-800">
						<NuxtLink
							v-for="order in data.recentOrders"
							:key="order.id"
							:to="localePath(`/admin/orders/${order.id}`)"
							class="group py-3 first:pt-1 last:pb-1 flex items-center justify-between gap-3 hover:bg-neutral-50 dark:hover:bg-neutral-800/50 active:bg-neutral-100/80 dark:active:bg-neutral-800 -mx-2 px-2 rounded-xl transition min-w-0">
							<div class="min-w-0 flex-1 space-y-1.5">
								<div class="flex items-center justify-between gap-2 min-w-0">
									<div class="flex items-center gap-2 min-w-0">
										<span dir="ltr" class="font-bold text-sm tabular-nums text-neutral-900 dark:text-neutral-100 shrink-0">
											#{{ toPersianDigits(order.number) }}
										</span>
										<span class="text-xs sm:text-sm font-medium text-neutral-700 dark:text-neutral-300 truncate">
											{{ order.customer_name || "مهمان" }}
										</span>
									</div>
									<AdminOrderStatusBadge :status="order.status" class="sm:hidden" />
								</div>

								<div class="flex items-center justify-between gap-2 text-xs">
									<div class="text-neutral-500 dark:text-neutral-400 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 min-w-0">
										<span v-if="order.city" class="truncate max-w-[120px]">{{ order.city }}</span>
										<span v-if="order.city" aria-hidden="true">•</span>
										<span class="whitespace-nowrap">{{ formatJalaliDate(order.date_created) }}</span>
									</div>

									<span class="sm:hidden text-xs font-bold text-emerald-600 dark:text-emerald-400 tabular-nums whitespace-nowrap shrink-0">
										<span dir="ltr" class="inline-block tabular-nums">
											{{ storePriceToFormattedToman(order.total, currency) }}
										</span>
										<span class="text-[11px] font-normal text-neutral-500 dark:text-neutral-400 mr-0.5">تومان</span>
									</span>
								</div>
							</div>

							<div class="hidden sm:flex items-center gap-3 shrink-0">
								<span class="text-sm font-bold text-emerald-600 dark:text-emerald-400 tabular-nums whitespace-nowrap">
									<span dir="ltr" class="inline-block tabular-nums">
										{{ storePriceToFormattedToman(order.total, currency) }}
									</span>
									<span class="text-xs font-normal text-neutral-500 dark:text-neutral-400 mr-1">تومان</span>
								</span>
								<AdminOrderStatusBadge :status="order.status" />
							</div>

							<UIcon
								name="i-iconamoon-arrow-left-2"
								size="16"
								class="text-neutral-400 group-hover:text-neutral-700 dark:group-hover:text-neutral-200 transition shrink-0"
								aria-hidden="true" />
						</NuxtLink>
					</div>

					<div v-else class="py-10 text-center space-y-2">
						<UIcon name="i-iconamoon-invoice-duotone" size="28" class="text-neutral-300 dark:text-neutral-700 mx-auto" aria-hidden="true" />
						<p class="text-xs sm:text-sm text-neutral-500 dark:text-neutral-400">
							سفارشی ثبت نشده است.
						</p>
					</div>
				</section>

				<!-- Out of Stock / Low Stock -->
				<section
					class="xl:col-span-5 bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-2xl p-4 sm:p-5 shadow-sm space-y-3 min-w-0">
					<div class="flex items-center justify-between gap-2">
						<h2 class="text-sm sm:text-base font-bold text-neutral-900 dark:text-neutral-100">
							نیازمند بررسی موجودی (&lt; ۱۰)
						</h2>
						<NuxtLink
							:to="localePath('/admin/products?stock_status=lowstock')"
							class="inline-flex items-center gap-1 min-h-[44px] sm:min-h-[36px] px-2 -ml-2 rounded-xl text-xs font-semibold text-[#1b8356] dark:text-[#40d195] hover:bg-[#23a26d]/10 transition shrink-0">
							<span>کم‌موجودها</span>
							<UIcon name="i-iconamoon-arrow-left-2" size="15" aria-hidden="true" />
						</NuxtLink>
					</div>

					<div v-if="data.attentionProducts.length" class="divide-y divide-neutral-100 dark:divide-neutral-800">
						<NuxtLink
							v-for="prod in data.attentionProducts"
							:key="prod.id"
							:to="localePath(`/admin/products/${prod.id}`)"
							class="group py-3 first:pt-1 last:pb-1 flex items-center justify-between gap-2.5 hover:bg-neutral-50 dark:hover:bg-neutral-800/50 active:bg-neutral-100/80 dark:active:bg-neutral-800 -mx-2 px-2 rounded-xl transition min-w-0">
							<div class="flex items-center gap-3 min-w-0 flex-1">
								<img
									v-if="prod.image?.url"
									:src="prod.image.url"
									:alt="prod.name"
									class="w-11 h-11 rounded-xl object-cover shrink-0 bg-neutral-100 dark:bg-neutral-800 border border-neutral-200/60 dark:border-neutral-700/60" />
								<div
									v-else
									class="w-11 h-11 rounded-xl bg-neutral-100 dark:bg-neutral-800 border border-neutral-200/60 dark:border-neutral-700/60 flex items-center justify-center shrink-0">
									<UIcon name="i-iconamoon-file-image-duotone" size="20" class="text-neutral-400" aria-hidden="true" />
								</div>
								<div class="min-w-0 flex-1">
									<div class="text-xs sm:text-sm font-semibold text-neutral-900 dark:text-neutral-100 line-clamp-2 leading-snug">
										{{ prod.name }}
									</div>
									<div
										dir="ltr"
										class="text-[11px] text-neutral-400 font-mono truncate text-right mt-0.5 tabular-nums">
										{{ prod.sku || "—" }}
									</div>
								</div>
							</div>

							<div class="flex items-center gap-1.5 shrink-0">
								<span
									:class="[
										'inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-semibold border whitespace-nowrap tabular-nums leading-none',
										getAdminProductStockSummary(prod, formatAdminNumber).tone === 'outofstock'
											? 'bg-red-500/10 text-red-700 dark:text-red-400 border-red-500/20'
											: 'bg-amber-500/10 text-amber-800 dark:text-amber-300 border-amber-500/25',
									]">
									{{ getAdminProductStockSummary(prod, formatAdminNumber).label }}
								</span>
								<UIcon
									name="i-iconamoon-arrow-left-2"
									size="15"
									class="text-neutral-400 group-hover:text-neutral-700 dark:group-hover:text-neutral-200 transition shrink-0"
									aria-hidden="true" />
							</div>
						</NuxtLink>
					</div>

					<div v-else class="py-10 text-center space-y-2">
						<UIcon name="i-iconamoon-check-bold" size="24" class="text-emerald-500 mx-auto" aria-hidden="true" />
						<p class="text-xs sm:text-sm text-neutral-500 dark:text-neutral-400">
							همه کالاها موجودی کافی دارند.
						</p>
					</div>
				</section>
			</div>
		</template>
	</div>
</template>
