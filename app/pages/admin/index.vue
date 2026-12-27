<script setup lang="ts">
import { formatJalaliDate, toPersianDigits } from "~~/shared/helpers";
import type { AdminDashboardResponse } from "~~/shared/types/admin";
import { storePriceToFormattedToman } from "~~/shared/utils/adminCurrency";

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
	<div class="space-y-6">
		<div class="flex flex-wrap items-center justify-between gap-3">
			<div>
				<h1 class="text-xl sm:text-2xl font-bold">{{ $t("admin.dashboard.title") }}</h1>
				<p class="text-xs sm:text-sm text-neutral-500 dark:text-neutral-400">
					{{ $t("admin.dashboard.subtitle") }}
				</p>
			</div>
			<button
				type="button"
				:disabled="pending"
				@click="refresh()"
				class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 transition disabled:opacity-50">
				<UIcon name="i-iconamoon-restart" size="15" :class="{ 'animate-spin': pending }" />
				<span>بروزرسانی</span>
			</button>
		</div>

		<!-- Loading -->
		<div v-if="pending && !data" class="grid grid-cols-2 lg:grid-cols-4 gap-4">
			<div
				v-for="i in 4"
				:key="i"
				class="h-28 rounded-3xl bg-neutral-200/70 dark:bg-neutral-800/70 animate-pulse" />
		</div>

		<!-- Error -->
		<div
			v-else-if="error && !data"
			class="p-6 rounded-3xl bg-red-500/10 border border-red-500/20 text-center space-y-3">
			<p class="text-sm font-medium text-red-600 dark:text-red-400">
				خطا در دریافت اطلاعات داشبورد از وردپرس
			</p>
			<button
				type="button"
				@click="refresh()"
				class="px-4 py-2 rounded-xl bg-red-600 text-white text-xs font-semibold">
				تلاش مجدد
			</button>
		</div>

		<!-- Content -->
		<template v-else-if="data">
			<!-- KPI Cards -->
			<div class="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
				<NuxtLink
					:to="localePath('/admin/orders?status=processing')"
					class="bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-3xl p-4 sm:p-5 hover:border-blue-500/40 transition">
					<div class="flex items-center justify-between text-xs text-neutral-500 mb-2">
						<span>سفارش‌های آماده ارسال</span>
						<UIcon name="i-iconamoon-box-duotone" size="18" class="text-blue-500" />
					</div>
					<div class="text-2xl font-bold">
						{{ toPersianDigits(data.kpis.processingOrders) }}
					</div>
					<div class="text-[11px] text-blue-600 dark:text-blue-400 mt-1">
						مشاهده و ثبت کد رهگیری ←
					</div>
				</NuxtLink>

				<div
					class="bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-3xl p-4 sm:p-5">
					<div class="flex items-center justify-between text-xs text-neutral-500 mb-2">
						<span>فروش امروز</span>
						<UIcon name="i-iconamoon-trend-up-bold" size="18" class="text-emerald-500" />
					</div>
					<div class="text-xl sm:text-2xl font-bold text-emerald-600 dark:text-emerald-400">
						{{ storePriceToFormattedToman(data.kpis.todayRevenue, currency) }}
						<span class="text-xs font-normal">تومان</span>
					</div>
					<div class="text-[11px] text-neutral-500 mt-1">
						{{ toPersianDigits(data.kpis.todayPaidCount) }} سفارش پرداخت‌شده
					</div>
				</div>

				<div
					class="bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-3xl p-4 sm:p-5">
					<div class="flex items-center justify-between text-xs text-neutral-500 mb-2">
						<span>فروش ۳۰ روز اخیر</span>
						<UIcon name="i-iconamoon-calendar-1-duotone" size="18" class="text-emerald-500" />
					</div>
					<div class="text-xl sm:text-2xl font-bold">
						{{ storePriceToFormattedToman(data.kpis.monthRevenue, currency) }}
						<span class="text-xs font-normal">تومان</span>
					</div>
					<div class="text-[11px] text-neutral-500 mt-1">
						{{ toPersianDigits(data.kpis.monthOrdersCount) }} سفارش موفق
					</div>
				</div>

				<NuxtLink
					:to="localePath('/admin/products?stock_status=outofstock')"
					class="bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-3xl p-4 sm:p-5 hover:border-amber-500/40 transition">
					<div class="flex items-center justify-between text-xs text-neutral-500 mb-2">
						<span>وضعیت محصولات</span>
						<UIcon name="i-iconamoon-attention-circle-duotone" size="18" class="text-amber-500" />
					</div>
					<div class="text-2xl font-bold">
						{{ toPersianDigits(data.kpis.publishedProducts) }}
					</div>
					<div class="text-[11px] text-amber-600 dark:text-amber-400 mt-1">
						{{ toPersianDigits(data.kpis.outOfStockCount) }} کالای ناموجود
					</div>
				</NuxtLink>
			</div>

			<!-- Two-Column Lists -->
			<div class="grid grid-cols-1 xl:grid-cols-12 gap-6">
				<!-- Recent Orders -->
				<div
					class="xl:col-span-7 bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-3xl p-5 space-y-4">
					<div class="flex items-center justify-between">
						<h2 class="text-base font-bold">آخرین سفارش‌ها</h2>
						<NuxtLink
							:to="localePath('/admin/orders')"
							class="text-xs font-medium text-[#23a26d] dark:text-[#40d195]">
							مشاهده همه ←
						</NuxtLink>
					</div>

					<div v-if="data.recentOrders.length" class="divide-y divide-neutral-100 dark:divide-neutral-800">
						<NuxtLink
							v-for="order in data.recentOrders"
							:key="order.id"
							:to="localePath(`/admin/orders/${order.id}`)"
							class="py-3 flex items-center justify-between gap-3 hover:bg-neutral-50 dark:hover:bg-neutral-800/50 -mx-2 px-2 rounded-2xl transition">
							<div class="min-w-0">
								<div class="flex items-center gap-2">
									<span class="font-bold text-sm">
										#{{ toPersianDigits(order.number) }}
									</span>
									<span class="text-xs text-neutral-500 truncate">
										{{ order.customer_name || "مهمان" }}
									</span>
								</div>
								<div class="text-[11px] text-neutral-400 mt-0.5">
									{{ order.city }} • {{ formatJalaliDate(order.date_created) }}
								</div>
							</div>
							<div class="flex items-center gap-3 shrink-0">
								<span class="text-xs font-bold">
									{{ storePriceToFormattedToman(order.total, currency) }} تومان
								</span>
								<AdminOrderStatusBadge :status="order.status" />
							</div>
						</NuxtLink>
					</div>
					<p v-else class="text-xs text-neutral-400 py-6 text-center">
						سفارشی ثبت نشده است.
					</p>
				</div>

				<!-- Out of Stock / Low Stock -->
				<div
					class="xl:col-span-5 bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-3xl p-5 space-y-4">
					<div class="flex items-center justify-between">
						<h2 class="text-base font-bold">کالاهای نیازمند بررسی موجودی</h2>
						<NuxtLink
							:to="localePath('/admin/products')"
							class="text-xs font-medium text-[#23a26d] dark:text-[#40d195]">
							مدیریت کالاها ←
						</NuxtLink>
					</div>

					<div v-if="data.attentionProducts.length" class="divide-y divide-neutral-100 dark:divide-neutral-800">
						<NuxtLink
							v-for="prod in data.attentionProducts"
							:key="prod.id"
							:to="localePath(`/admin/products/${prod.id}`)"
							class="py-2.5 flex items-center justify-between gap-3 hover:bg-neutral-50 dark:hover:bg-neutral-800/50 -mx-2 px-2 rounded-2xl transition">
							<div class="flex items-center gap-2.5 min-w-0">
								<img
									v-if="prod.image?.url"
									:src="prod.image.url"
									alt=""
									class="w-10 h-10 rounded-xl object-cover shrink-0 bg-neutral-100" />
								<div class="min-w-0">
									<div class="text-xs font-semibold truncate">{{ prod.name }}</div>
									<div class="text-[11px] text-neutral-400 font-mono">
										{{ prod.sku || "-" }}
									</div>
								</div>
							</div>
							<span
								:class="[
									'px-2.5 py-1 rounded-full text-[11px] font-semibold shrink-0',
									prod.stock_status === 'outofstock'
										? 'bg-red-500/15 text-red-600 dark:text-red-400'
										: 'bg-amber-500/15 text-amber-600 dark:text-amber-400',
								]">
								{{
									prod.stock_status === "outofstock"
										? "ناموجود"
										: `موجودی: ${toPersianDigits(prod.stock_quantity ?? 0)}`
								}}
							</span>
						</NuxtLink>
					</div>
					<p v-else class="text-xs text-neutral-400 py-6 text-center">
						همه کالاها موجودی کافی دارند.
					</p>
				</div>
			</div>
		</template>
	</div>
</template>
