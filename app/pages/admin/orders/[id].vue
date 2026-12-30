<script setup lang="ts">
import { useClipboard } from "@vueuse/core";
import { push } from "notivue";
import { formatJalaliDate, toPersianDigits } from "~~/shared/helpers";
import type { AdminOrderDetail, UpdateOrderPayload } from "~~/shared/types/admin";
import {
	formatAdminNumber,
	storePriceToFormattedToman,
} from "~~/shared/utils/adminCurrency";
import { ADMIN_ORDER_STATUS_OPTIONS } from "~~/shared/utils/adminOrderStatus";

definePageMeta({
	layout: "admin",
	middleware: ["admin-auth"],
});

useSeoMeta({
	title: "جزئیات سفارش",
	robots: "noindex, nofollow",
});

const route = useRoute();
const localePath = useLocalePath();
const { adminFetch, notifyError } = useAdminApi();
const { site } = useAppConfig();

const orderId = computed(() => route.params.id as string);

const {
	data,
	pending,
	error,
	refresh,
} = await useAsyncData<{ order: AdminOrderDetail; currency: string }>(
	() => `admin-order-${orderId.value}`,
	() => adminFetch(`/api/admin/orders/${orderId.value}`),
	{ watch: [orderId] },
);

const order = computed(() => data.value?.order || null);
const currency = computed(() => data.value?.currency || order.value?.currency || "IRR");

const statusInput = ref("");
const trackingInput = ref("");
const statusNoteInput = ref("");
const completeOnTracking = ref(false);
const isSavingTracking = ref(false);
const isSavingStatus = ref(false);
const showStatusConfirm = ref(false);

const DESTRUCTIVE_ORDER_STATUSES = new Set(["cancelled", "refunded"]);
const isStatusChanged = computed(() =>
	Boolean(order.value && statusInput.value && statusInput.value !== order.value.status),
);
const isDestructiveTargetStatus = computed(() => DESTRUCTIVE_ORDER_STATUSES.has(statusInput.value));

const newNoteText = ref("");
const isCustomerNote = ref(false);
const isAddingNote = ref(false);

const copiedKey = ref<string | null>(null);
let copiedTimer: ReturnType<typeof setTimeout> | null = null;

onBeforeUnmount(() => {
	if (copiedTimer) clearTimeout(copiedTimer);
});

watch(
	order,
	(o) => {
		if (!o) return;
		statusInput.value = o.status;
		trackingInput.value = o.post_tracking_code || "";
		showStatusConfirm.value = false;
	},
	{ immediate: true },
);

watch(statusInput, () => {
	showStatusConfirm.value = false;
});

const { copy, isSupported: isClipboardSupported } = useClipboard({ legacy: true });

const shippingRecipient = computed(() => {
	if (!order.value) return null;
	const s = order.value.shipping;
	const b = order.value.billing;
	const hasShipping = Boolean(s?.address_1 || s?.city);
	return {
		name: `${(hasShipping ? s.first_name : b.first_name) || ""} ${(hasShipping ? s.last_name : b.last_name) || ""}`.trim(),
		phone: (hasShipping ? s.phone : b.phone) || b.phone,
		state: (hasShipping ? s.state : b.state) || b.state,
		city: (hasShipping ? s.city : b.city) || b.city,
		address_1: (hasShipping ? s.address_1 : b.address_1) || b.address_1,
		postcode: (hasShipping ? s.postcode : b.postcode) || b.postcode,
	};
});

const fullShippingAddress = computed(() => {
	const r = shippingRecipient.value;
	if (!r) return "";
	return [r.state, r.city, r.address_1].filter(Boolean).join("، ");
});

async function saveTrackingCode() {
	if (!order.value || isSavingTracking.value || isSavingStatus.value) return;
	isSavingTracking.value = true;

	try {
		const trimmedTracking = trackingInput.value.trim();
		const body: UpdateOrderPayload = {
			post_tracking_code: trimmedTracking,
		};
		if (
			completeOnTracking.value &&
			trimmedTracking &&
			order.value.status !== "completed"
		) {
			body.status = "completed";
		}

		const res = await adminFetch<{ order: AdminOrderDetail; currency: string }>(
			`/api/admin/orders/${order.value.id}`,
			{
				method: "PATCH",
				body,
			},
		);

		data.value = res;
		push.success("کد رهگیری ذخیره شد");
	} catch (err) {
		notifyError(err, "خطا در ذخیره کد رهگیری");
	} finally {
		isSavingTracking.value = false;
	}
}

function requestStatusUpdate() {
	if (!order.value || isSavingStatus.value || isSavingTracking.value) return;
	if (!isStatusChanged.value) {
		push.warning("لطفاً ابتدا وضعیت جدیدی انتخاب کنید");
		return;
	}
	if (isDestructiveTargetStatus.value && !showStatusConfirm.value) {
		showStatusConfirm.value = true;
		return;
	}
	void executeStatusUpdate();
}

async function executeStatusUpdate() {
	if (!order.value || isSavingStatus.value || isSavingTracking.value) return;
	if (!isStatusChanged.value) return;
	isSavingStatus.value = true;

	try {
		const body: UpdateOrderPayload = {
			status: statusInput.value,
		};
		const trimmedNote = statusNoteInput.value.trim();
		if (trimmedNote) {
			body.note = trimmedNote;
		}

		const res = await adminFetch<{ order: AdminOrderDetail; currency: string }>(
			`/api/admin/orders/${order.value.id}`,
			{
				method: "PATCH",
				body,
			},
		);

		data.value = res;
		statusNoteInput.value = "";
		showStatusConfirm.value = false;
		push.success("وضعیت سفارش بروزرسانی شد");
	} catch (err) {
		notifyError(err, "خطا در بروزرسانی وضعیت سفارش");
	} finally {
		isSavingStatus.value = false;
	}
}

async function handleAddNote() {
	if (!order.value || isAddingNote.value || !newNoteText.value.trim()) return;
	isAddingNote.value = true;
	try {
		const res = await adminFetch<{ order: AdminOrderDetail; currency: string }>(
			`/api/admin/orders/${order.value.id}/notes`,
			{
				method: "POST",
				body: {
					note: newNoteText.value.trim(),
					is_customer_note: isCustomerNote.value,
				},
			},
		);
		data.value = res;
		newNoteText.value = "";
		push.success("یادداشت ثبت شد");
	} catch (err) {
		notifyError(err, "خطا در ثبت یادداشت");
	} finally {
		isAddingNote.value = false;
	}
}

async function copyText(text: string, label: string, key?: string) {
	if (!text) return;
	if (!isClipboardSupported.value) {
		push.error("مرورگر شما از کپی خودکار پشتیبانی نمی‌کند");
		return;
	}
	try {
		await copy(text);
		push.success(`${label} کپی شد`);
		if (key) {
			copiedKey.value = key;
			if (copiedTimer) clearTimeout(copiedTimer);
			copiedTimer = setTimeout(() => {
				if (copiedKey.value === key) copiedKey.value = null;
			}, 2000);
		}
	} catch {
		push.error("کپی انجام نشد");
	}
}

function printPackingSlip() {
	if (typeof window !== "undefined") {
		window.print();
	}
}
</script>

<template>
	<!-- Loading Skeleton -->
	<div
		v-if="pending && !order"
		class="space-y-4 sm:space-y-6"
		aria-busy="true"
		aria-label="در حال بارگذاری جزئیات سفارش">
		<div class="bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-2xl p-4 sm:p-5 shadow-sm flex items-center justify-between gap-3">
			<div class="flex items-center gap-3 flex-1">
				<div class="w-11 h-11 rounded-xl bg-neutral-200/80 dark:bg-neutral-800 animate-pulse shrink-0" />
				<div class="space-y-2 flex-1">
					<div class="h-5 w-40 rounded-md bg-neutral-200/80 dark:bg-neutral-800 animate-pulse" />
					<div class="h-3.5 w-28 rounded-md bg-neutral-100 dark:bg-neutral-800/70 animate-pulse" />
				</div>
			</div>
			<div class="hidden sm:block h-10 w-36 rounded-xl bg-neutral-200/80 dark:bg-neutral-800 animate-pulse" />
		</div>
		<div class="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6">
			<div class="lg:col-span-4 space-y-4">
				<div class="h-52 rounded-2xl bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 p-4 animate-pulse shadow-sm" />
				<div class="h-44 rounded-2xl bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 p-4 animate-pulse shadow-sm" />
			</div>
			<div class="lg:col-span-8 space-y-4">
				<div class="h-56 rounded-2xl bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 p-4 animate-pulse shadow-sm" />
				<div class="h-64 rounded-2xl bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 p-4 animate-pulse shadow-sm" />
			</div>
		</div>
	</div>

	<!-- Error State -->
	<div
		v-else-if="error && !order"
		role="alert"
		class="bg-white dark:bg-neutral-900 border border-red-500/25 rounded-2xl p-6 text-center space-y-4 shadow-sm">
		<div class="w-11 h-11 rounded-2xl bg-red-500/10 text-red-600 dark:text-red-400 flex items-center justify-center mx-auto">
			<UIcon name="i-iconamoon-attention-circle-duotone" size="24" aria-hidden="true" />
		</div>
		<p class="text-sm font-semibold text-red-600 dark:text-red-400">
			سفارش یافت نشد یا خطایی در دریافت اطلاعات رخ داد.
		</p>
		<div class="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2.5">
			<button
				type="button"
				@click="refresh()"
				class="inline-flex items-center justify-center min-h-[44px] sm:min-h-[40px] px-5 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs sm:text-sm font-semibold transition">
				تلاش مجدد
			</button>
			<NuxtLink
				:to="localePath('/admin/orders')"
				class="inline-flex items-center justify-center min-h-[44px] sm:min-h-[40px] px-5 py-2 rounded-xl text-xs sm:text-sm font-medium bg-neutral-100 hover:bg-neutral-200/80 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-800 dark:text-neutral-200 transition">
				بازگشت به لیست سفارش‌ها
			</NuxtLink>
		</div>
	</div>

	<template v-else-if="order">
		<!-- Screen View -->
		<div class="print:hidden space-y-4 sm:space-y-6">
			<!-- 1. Summary Header -->
			<header
				class="bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-2xl p-4 sm:p-5 shadow-sm flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
				<div class="flex items-start sm:items-center gap-3 min-w-0">
					<NuxtLink
						:to="localePath('/admin/orders')"
						aria-label="بازگشت به لیست سفارش‌ها"
						class="min-h-[44px] min-w-[44px] w-11 h-11 sm:min-h-[40px] sm:min-w-[40px] sm:w-10 sm:h-10 rounded-xl bg-neutral-100 hover:bg-neutral-200/80 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-200 flex items-center justify-center transition shrink-0">
						<UIcon name="i-iconamoon-arrow-right-2-bold" size="18" aria-hidden="true" />
					</NuxtLink>

					<div class="min-w-0 flex-1 space-y-1">
						<div class="flex items-center gap-2 flex-wrap">
							<h1 class="text-lg sm:text-2xl font-bold tracking-tight text-neutral-900 dark:text-neutral-100 flex items-center gap-1.5">
								<span>سفارش</span>
								<span dir="ltr" class="inline-block tabular-nums">
									#{{ toPersianDigits(order.number) }}
								</span>
							</h1>
							<AdminOrderStatusBadge :status="order.status" />
						</div>
						<div class="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs sm:text-sm text-neutral-500 dark:text-neutral-400">
							<span class="tabular-nums">ثبت‌شده در {{ formatJalaliDate(order.date_created) }}</span>
							<span aria-hidden="true">•</span>
							<span class="font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
								<span dir="ltr" class="inline-block tabular-nums">
									{{ storePriceToFormattedToman(order.total, currency) }}
								</span>
								<span class="text-xs font-normal text-neutral-500 dark:text-neutral-400 mr-1">تومان</span>
							</span>
						</div>
					</div>
				</div>

				<button
					type="button"
					@click="printPackingSlip"
					class="inline-flex items-center justify-center gap-2 w-full sm:w-auto min-h-[44px] sm:min-h-[40px] px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-950 hover:opacity-90 active:scale-[0.99] transition shrink-0">
					<UIcon name="i-iconamoon-printer-duotone" size="17" aria-hidden="true" />
					<span>چاپ برچسب ارسال / فاکتور</span>
				</button>
			</header>

			<!-- Responsive Content Grid
				Mobile order: Tracking -> Status -> Customer & Shipping -> Order Items -> Financial Breakdown -> Timeline Notes
				Desktop (>= lg): Right 8 cols = Customer/Items/Financial/Notes | Left 4 cols (sticky) = Tracking + Status -->
			<div class="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6 items-start">
				<!-- 2. Fulfillment Action Column (Tracking + Status) -->
				<div class="lg:col-start-9 lg:col-span-4 lg:row-start-1 space-y-4 sm:space-y-6 lg:sticky lg:top-6 min-w-0">
					<!-- Tracking Code Card -->
					<section
						class="bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-2xl p-4 sm:p-5 shadow-sm space-y-3.5 min-w-0">
						<div class="flex items-center justify-between gap-2">
							<div class="flex items-center gap-2 min-w-0">
								<span class="w-8 h-8 rounded-xl bg-emerald-500/10 text-[#23a26d] dark:text-[#40d195] flex items-center justify-center shrink-0">
									<UIcon name="i-iconamoon-delivery-fast-duotone" size="18" aria-hidden="true" />
								</span>
								<h2 class="text-sm sm:text-base font-bold text-neutral-900 dark:text-neutral-100 truncate">
									کد رهگیری پست / تیپاکس
								</h2>
							</div>
							<button
								v-if="trackingInput.trim()"
								type="button"
								@click="copyText(trackingInput.trim(), 'کد رهگیری', 'tracking')"
								class="inline-flex items-center justify-center gap-1 min-h-[44px] sm:min-h-[34px] px-3 rounded-xl text-xs font-semibold bg-neutral-100 hover:bg-neutral-200/80 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-200 transition shrink-0">
								<UIcon
									:name="copiedKey === 'tracking' ? 'i-iconamoon-check-bold' : 'i-iconamoon-copy-duotone'"
									size="15"
									:class="copiedKey === 'tracking' ? 'text-emerald-600 dark:text-emerald-400' : ''"
									aria-hidden="true" />
								<span>{{ copiedKey === "tracking" ? "کپی شد" : "کپی" }}</span>
							</button>
						</div>

						<p class="text-xs text-neutral-500 dark:text-neutral-400 leading-5">
							با ذخیره این کد، وضعیت سفارش در صفحه «پیگیری سفارش» مشتری به «تحویل به پست» تغییر می‌کند.
						</p>

						<input
							v-model="trackingInput"
							type="text"
							dir="ltr"
							placeholder="مثلاً 123456789012345678901234"
							aria-label="کد رهگیری پستی"
							class="w-full min-h-[44px] h-11 sm:h-10 px-3.5 rounded-xl text-base sm:text-sm font-mono tabular-nums bg-neutral-50 dark:bg-neutral-800/80 border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 outline-none focus:bg-white dark:focus:bg-neutral-900 focus:border-[#23a26d] dark:focus:border-[#40d195] focus:ring-2 focus:ring-[#23a26d]/15 transition" />

						<label class="flex items-center gap-2.5 min-h-[44px] sm:min-h-[36px] text-xs sm:text-sm text-neutral-600 dark:text-neutral-300 cursor-pointer select-none">
							<input v-model="completeOnTracking" type="checkbox" class="w-4 h-4 rounded shrink-0 accent-[#23a26d]" />
							<span>پس از ثبت کد، وضعیت سفارش را «تکمیل‌شده» کن</span>
						</label>

						<button
							type="button"
							:disabled="isSavingTracking || isSavingStatus"
							@click="saveTrackingCode()"
							class="w-full inline-flex items-center justify-center gap-2 min-h-[44px] sm:min-h-[40px] px-4 py-2 rounded-xl text-sm font-semibold bg-[#23a26d] dark:bg-[#40d195] text-white dark:text-neutral-950 hover:brightness-105 active:scale-[0.99] transition disabled:opacity-50">
							<UIcon v-if="isSavingTracking" name="i-svg-spinners-90-ring-with-bg" size="16" aria-hidden="true" />
							<span>ذخیره کد رهگیری</span>
						</button>
					</section>

					<!-- Order Status Card -->
					<section
						class="bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-2xl p-4 sm:p-5 shadow-sm space-y-3.5 min-w-0">
						<h2 class="text-sm sm:text-base font-bold text-neutral-900 dark:text-neutral-100">
							تغییر وضعیت سفارش
						</h2>

						<div class="space-y-1.5">
							<label for="order-status-select" class="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
								وضعیت جدید
							</label>
							<select
								id="order-status-select"
								v-model="statusInput"
								aria-label="وضعیت جدید سفارش"
								:disabled="isSavingStatus || isSavingTracking"
								class="w-full min-h-[44px] h-11 sm:h-10 px-3.5 rounded-xl text-base sm:text-sm bg-neutral-50 dark:bg-neutral-800/80 border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 outline-none focus:bg-white dark:focus:bg-neutral-900 focus:border-[#23a26d] dark:focus:border-[#40d195] focus:ring-2 focus:ring-[#23a26d]/15 disabled:opacity-50 transition">
								<option
									v-for="opt in ADMIN_ORDER_STATUS_OPTIONS"
									:key="opt.value"
									:value="opt.value">
									{{ opt.label }}
								</option>
							</select>
						</div>

						<input
							v-model="statusNoteInput"
							type="text"
							:disabled="!isStatusChanged || isSavingStatus || isSavingTracking"
							placeholder="توضیح تغییر وضعیت (اختیاری)"
							aria-label="توضیح تغییر وضعیت"
							class="w-full min-h-[44px] h-11 sm:h-10 px-3.5 rounded-xl text-base sm:text-sm bg-neutral-50 dark:bg-neutral-800/80 border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 outline-none focus:bg-white dark:focus:bg-neutral-900 focus:border-[#23a26d] dark:focus:border-[#40d195] focus:ring-2 focus:ring-[#23a26d]/15 disabled:opacity-50 transition" />

						<!-- Inline Confirmation for Destructive Statuses (cancelled / refunded) -->
						<div
							v-if="showStatusConfirm"
							role="alert"
							class="p-3.5 rounded-xl bg-red-500/10 border border-red-500/25 space-y-3">
							<p class="text-xs font-medium text-red-700 dark:text-red-300 leading-5">
								تغییر وضعیت به «{{ statusInput === "cancelled" ? "لغو شده" : "مرجوع شده" }}» ممکن است موجودی انبار را بازگرداند و اعلان سیستم ارسال کند. ادامه می‌دهید؟
							</p>
							<div class="flex items-center gap-2">
								<button
									type="button"
									:disabled="isSavingStatus"
									@click="executeStatusUpdate()"
									class="flex-1 inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[38px] px-3 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold transition disabled:opacity-50">
									<UIcon v-if="isSavingStatus" name="i-svg-spinners-90-ring-with-bg" size="14" aria-hidden="true" />
									<span>بله، تغییر وضعیت</span>
								</button>
								<button
									type="button"
									:disabled="isSavingStatus"
									@click="showStatusConfirm = false"
									class="min-h-[44px] sm:min-h-[38px] px-3.5 rounded-xl bg-neutral-200/80 dark:bg-neutral-800 text-neutral-800 dark:text-neutral-200 text-xs font-semibold transition disabled:opacity-50">
									انصراف
								</button>
							</div>
						</div>

						<button
							v-else
							type="button"
							:disabled="!isStatusChanged || isSavingStatus || isSavingTracking"
							@click="requestStatusUpdate()"
							class="w-full inline-flex items-center justify-center gap-2 min-h-[44px] sm:min-h-[40px] px-4 py-2 rounded-xl text-sm font-semibold bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-950 hover:opacity-90 active:scale-[0.99] transition disabled:opacity-50">
							<UIcon v-if="isSavingStatus" name="i-svg-spinners-90-ring-with-bg" size="16" aria-hidden="true" />
							<span>بروزرسانی وضعیت</span>
						</button>
					</section>
				</div>

				<!-- 3-6. Main Details Column (Customer & Shipping, Items, Financial Breakdown, Notes Timeline) -->
				<div class="lg:col-start-1 lg:col-span-8 lg:row-start-1 space-y-4 sm:space-y-6 min-w-0">
					<!-- 3. Customer & Shipping Card -->
					<section
						v-if="shippingRecipient"
						class="bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-2xl p-4 sm:p-5 shadow-sm space-y-4 min-w-0">
						<div class="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
							<h2 class="text-sm sm:text-base font-bold text-neutral-900 dark:text-neutral-100">
								مشخصات گیرنده و ارسال
							</h2>
							<button
								type="button"
								@click="
									copyText(
										`${shippingRecipient.name}\n${shippingRecipient.phone}\n${fullShippingAddress}\nکد پستی: ${shippingRecipient.postcode}`,
										'آدرس و مشخصات ارسال',
										'full-address',
									)
								"
								class="inline-flex items-center justify-center gap-1.5 w-full sm:w-auto min-h-[44px] sm:min-h-[36px] px-3.5 py-2 rounded-xl text-xs font-semibold bg-neutral-100 hover:bg-neutral-200/80 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-800 dark:text-neutral-200 transition shrink-0">
								<UIcon
									:name="copiedKey === 'full-address' ? 'i-iconamoon-check-bold' : 'i-iconamoon-copy-duotone'"
									size="15"
									:class="copiedKey === 'full-address' ? 'text-emerald-600 dark:text-emerald-400' : ''"
									aria-hidden="true" />
								<span>{{ copiedKey === "full-address" ? "کپی شد" : "کپی کامل آدرس" }}</span>
							</button>
						</div>

						<div class="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
							<!-- Recipient Name -->
							<div class="p-3.5 rounded-xl bg-neutral-50 dark:bg-neutral-800/60 border border-neutral-100 dark:border-neutral-800 min-w-0">
								<div class="text-xs font-medium text-neutral-500 dark:text-neutral-400 mb-1">
									نام گیرنده
								</div>
								<div class="font-semibold text-neutral-900 dark:text-neutral-100 break-words">
									{{ shippingRecipient.name || "—" }}
								</div>
							</div>

							<!-- Phone with Direct Call + Copy -->
							<div class="p-3.5 rounded-xl bg-neutral-50 dark:bg-neutral-800/60 border border-neutral-100 dark:border-neutral-800 space-y-2.5 min-w-0">
								<div>
									<div class="text-xs font-medium text-neutral-500 dark:text-neutral-400 mb-1">
										شماره همراه
									</div>
									<div
										v-if="shippingRecipient.phone"
										dir="ltr"
										class="font-mono font-semibold text-neutral-900 dark:text-neutral-100 tabular-nums text-right break-all">
										{{ shippingRecipient.phone }}
									</div>
									<span v-else class="font-semibold text-neutral-400">—</span>
								</div>
								<div v-if="shippingRecipient.phone" class="flex items-center gap-2">
									<a
										:href="`tel:${shippingRecipient.phone}`"
										class="flex-1 inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[36px] px-3 rounded-xl text-xs font-semibold bg-[#23a26d]/10 dark:bg-[#40d195]/15 text-[#1b8356] dark:text-[#40d195] hover:bg-[#23a26d]/15 transition">
										<UIcon name="i-iconamoon-phone-duotone" size="15" aria-hidden="true" />
										<span>تماس</span>
									</a>
									<button
										type="button"
										@click="copyText(shippingRecipient.phone, 'شماره تماس', 'phone')"
										class="flex-1 inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[36px] px-3 rounded-xl text-xs font-semibold bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-700 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition">
										<UIcon
											:name="copiedKey === 'phone' ? 'i-iconamoon-check-bold' : 'i-iconamoon-copy-duotone'"
											size="15"
											:class="copiedKey === 'phone' ? 'text-emerald-600 dark:text-emerald-400' : ''"
											aria-hidden="true" />
										<span>{{ copiedKey === "phone" ? "کپی شد" : "کپی" }}</span>
									</button>
								</div>
							</div>

							<!-- Full Address + Postal Code -->
							<div class="sm:col-span-2 p-3.5 rounded-xl bg-neutral-50 dark:bg-neutral-800/60 border border-neutral-100 dark:border-neutral-800 space-y-3 min-w-0">
								<div class="flex items-start justify-between gap-2">
									<div class="min-w-0 flex-1 space-y-1">
										<div class="text-xs font-medium text-neutral-500 dark:text-neutral-400">
											آدرس پستی
										</div>
										<div class="text-sm font-medium text-neutral-900 dark:text-neutral-100 leading-6 break-words">
											{{ fullShippingAddress || "—" }}
										</div>
									</div>
									<button
										v-if="fullShippingAddress"
										type="button"
										@click="copyText(fullShippingAddress, 'نشانی پستی', 'address')"
										class="inline-flex items-center justify-center gap-1 min-h-[44px] sm:min-h-[34px] px-3 rounded-xl text-xs font-semibold bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-700 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition shrink-0">
										<UIcon
											:name="copiedKey === 'address' ? 'i-iconamoon-check-bold' : 'i-iconamoon-copy-duotone'"
											size="14"
											:class="copiedKey === 'address' ? 'text-emerald-600 dark:text-emerald-400' : ''"
											aria-hidden="true" />
										<span>{{ copiedKey === "address" ? "کپی شد" : "کپی" }}</span>
									</button>
								</div>

								<div class="pt-2.5 border-t border-neutral-200/70 dark:border-neutral-700/70 flex flex-wrap items-center justify-between gap-2">
									<div class="flex items-center gap-2 text-xs min-w-0">
										<span class="text-neutral-500 dark:text-neutral-400 shrink-0">کد پستی:</span>
										<span
											dir="ltr"
											class="font-mono font-semibold text-neutral-900 dark:text-neutral-100 tabular-nums break-all">
											{{ shippingRecipient.postcode || "—" }}
										</span>
									</div>
									<button
										v-if="shippingRecipient.postcode"
										type="button"
										@click="copyText(shippingRecipient.postcode, 'کد پستی', 'postcode')"
										class="inline-flex items-center justify-center gap-1 min-h-[44px] sm:min-h-[34px] px-3 rounded-xl text-xs font-semibold bg-blue-500/10 text-blue-700 dark:text-blue-300 hover:bg-blue-500/15 transition shrink-0">
										<UIcon
											:name="copiedKey === 'postcode' ? 'i-iconamoon-check-bold' : 'i-iconamoon-copy-duotone'"
											size="14"
											:class="copiedKey === 'postcode' ? 'text-emerald-600 dark:text-emerald-400' : ''"
											aria-hidden="true" />
										<span>{{ copiedKey === "postcode" ? "کپی شد" : "کپی کد پستی" }}</span>
									</button>
								</div>
							</div>
						</div>

						<div
							v-if="order.customer_note"
							class="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs sm:text-sm text-amber-900 dark:text-amber-200 leading-relaxed break-words">
							<span class="font-bold">توضیح مشتری: </span>
							<span>{{ order.customer_note }}</span>
						</div>
					</section>

					<!-- 4. Order Items Card -->
					<section
						class="bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-2xl p-4 sm:p-5 shadow-sm space-y-3 min-w-0">
						<div class="flex items-center justify-between gap-2">
							<h2 class="text-sm sm:text-base font-bold text-neutral-900 dark:text-neutral-100">
								اقلام سفارش
							</h2>
							<span class="text-xs font-medium text-neutral-500 dark:text-neutral-400 tabular-nums">
								{{ formatAdminNumber(order.line_items.length) }} ردیف
							</span>
						</div>

						<div class="divide-y divide-neutral-100 dark:divide-neutral-800">
							<div
								v-for="item in order.line_items"
								:key="item.id"
								class="py-3.5 first:pt-1 last:pb-1 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between min-w-0">
								<div class="flex items-start gap-3 min-w-0 flex-1">
									<img
										v-if="item.image"
										:src="item.image"
										:alt="item.name"
										class="w-14 h-14 aspect-square rounded-xl object-cover bg-neutral-100 dark:bg-neutral-800 border border-neutral-200/60 dark:border-neutral-700/60 shrink-0" />
									<div
										v-else
										class="w-14 h-14 aspect-square rounded-xl bg-neutral-100 dark:bg-neutral-800 border border-neutral-200/60 dark:border-neutral-700/60 flex items-center justify-center shrink-0">
										<UIcon name="i-iconamoon-box-duotone" size="20" class="text-neutral-400" aria-hidden="true" />
									</div>

									<div class="min-w-0 flex-1 space-y-1.5">
										<div class="text-sm font-semibold text-neutral-900 dark:text-neutral-100 leading-snug break-words">
											{{ item.name }}
										</div>
										<div
											v-if="item.attributes?.length"
											class="flex flex-wrap gap-1.5">
											<span
												v-for="attr in item.attributes"
												:key="attr.key"
												class="px-2 py-0.5 rounded-lg bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 text-[11px] font-medium">
												{{ attr.key }}: {{ attr.value }}
											</span>
										</div>
										<div
											dir="ltr"
											class="text-[11px] text-neutral-400 font-mono text-right break-all tabular-nums">
											SKU: {{ item.sku || "—" }}
										</div>
									</div>
								</div>

								<div class="flex items-center justify-between sm:flex-col sm:items-end gap-1 shrink-0 pt-1 sm:pt-0 pr-[4.25rem] sm:pr-0">
									<div class="text-xs font-medium text-neutral-500 dark:text-neutral-400 tabular-nums">
										{{ formatAdminNumber(item.quantity) }} عدد
									</div>
									<div class="text-sm font-bold text-neutral-900 dark:text-neutral-100 tabular-nums whitespace-nowrap">
										<span dir="ltr" class="inline-block tabular-nums">
											{{ storePriceToFormattedToman(item.total, currency) }}
										</span>
										<span class="text-xs font-normal text-neutral-500 dark:text-neutral-400 mr-1">تومان</span>
									</div>
								</div>
							</div>
						</div>
					</section>

					<!-- 5. Financial Breakdown & Payment Card -->
					<section
						class="bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-2xl p-4 sm:p-5 shadow-sm space-y-4 min-w-0">
						<h2 class="text-sm sm:text-base font-bold text-neutral-900 dark:text-neutral-100">
							خلاصه مالی و پرداخت
						</h2>

						<div class="space-y-2.5 text-sm">
							<div class="flex items-center justify-between gap-2 text-xs sm:text-sm text-neutral-600 dark:text-neutral-400">
								<span>جمع اقلام</span>
								<span class="font-medium text-neutral-900 dark:text-neutral-100 tabular-nums whitespace-nowrap">
									<span dir="ltr" class="inline-block tabular-nums">
										{{ storePriceToFormattedToman(order.subtotal, currency) }}
									</span>
									<span class="text-xs font-normal text-neutral-500 mr-1">تومان</span>
								</span>
							</div>

							<div
								v-if="Number(order.discount_total) > 0"
								class="flex items-center justify-between gap-2 text-xs sm:text-sm text-red-600 dark:text-red-400">
								<span>تخفیف</span>
								<span class="font-semibold tabular-nums whitespace-nowrap">
									<span dir="ltr" class="inline-block tabular-nums">
										-{{ storePriceToFormattedToman(order.discount_total, currency) }}
									</span>
									<span class="text-xs font-normal mr-1">تومان</span>
								</span>
							</div>

							<div class="flex items-center justify-between gap-2 text-xs sm:text-sm text-neutral-600 dark:text-neutral-400">
								<span>هزینه ارسال</span>
								<span class="font-medium text-neutral-900 dark:text-neutral-100 tabular-nums whitespace-nowrap">
									<template v-if="Number(order.shipping_total) > 0">
										<span dir="ltr" class="inline-block tabular-nums">
											{{ storePriceToFormattedToman(order.shipping_total, currency) }}
										</span>
										<span class="text-xs font-normal text-neutral-500 mr-1">تومان</span>
									</template>
									<span v-else class="text-emerald-600 dark:text-emerald-400 font-semibold">رایگان</span>
								</span>
							</div>

							<div class="flex items-center justify-between gap-2 text-sm sm:text-base font-bold pt-3 border-t border-neutral-100 dark:border-neutral-800">
								<span class="text-neutral-900 dark:text-neutral-100">مبلغ نهایی پرداخت‌شده</span>
								<span class="text-emerald-600 dark:text-emerald-400 tabular-nums whitespace-nowrap">
									<span dir="ltr" class="inline-block tabular-nums">
										{{ storePriceToFormattedToman(order.total, currency) }}
									</span>
									<span class="text-xs font-normal text-neutral-500 dark:text-neutral-400 mr-1">تومان</span>
								</span>
							</div>
						</div>

						<div class="pt-3.5 border-t border-neutral-100 dark:border-neutral-800 space-y-2 text-xs sm:text-sm">
							<div class="flex items-start justify-between gap-3">
								<span class="text-neutral-500 dark:text-neutral-400 shrink-0">درگاه پرداخت</span>
								<span class="font-semibold text-neutral-900 dark:text-neutral-100 text-left break-words">
									{{ order.payment_method_title || order.payment_method || "—" }}
								</span>
							</div>
							<div class="flex items-start justify-between gap-3">
								<span class="text-neutral-500 dark:text-neutral-400 shrink-0">کد پیگیری تراکنش</span>
								<span dir="ltr" class="font-mono font-semibold text-neutral-900 dark:text-neutral-100 tabular-nums break-all text-left">
									{{ order.transaction_id || "—" }}
								</span>
							</div>
							<div v-if="order.zibal_track_id" class="flex items-start justify-between gap-3">
								<span class="text-neutral-500 dark:text-neutral-400 shrink-0">شناسه زیبال (trackId)</span>
								<span dir="ltr" class="font-mono text-neutral-700 dark:text-neutral-300 tabular-nums break-all text-left">
									{{ order.zibal_track_id }}
								</span>
							</div>
							<div v-if="order.bitpay_id_get" class="flex items-start justify-between gap-3">
								<span class="text-neutral-500 dark:text-neutral-400 shrink-0">شناسه بیت‌پی (id_get)</span>
								<span dir="ltr" class="font-mono text-neutral-700 dark:text-neutral-300 tabular-nums break-all text-left">
									{{ order.bitpay_id_get }}
								</span>
							</div>
						</div>
					</section>

					<!-- 6. Timeline-Style Order Notes Card -->
					<section
						class="bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-2xl p-4 sm:p-5 shadow-sm space-y-4 min-w-0">
						<h2 class="text-sm sm:text-base font-bold text-neutral-900 dark:text-neutral-100">
							یادداشت‌ها و تاریخچه سفارش
						</h2>

						<form class="space-y-3" @submit.prevent="handleAddNote">
							<textarea
								v-model="newNoteText"
								rows="2"
								placeholder="یادداشت جدید بنویسید..."
								aria-label="متن یادداشت جدید"
								class="w-full min-h-[84px] p-3.5 rounded-xl text-base sm:text-sm bg-neutral-50 dark:bg-neutral-800/80 border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 outline-none focus:bg-white dark:focus:bg-neutral-900 focus:border-[#23a26d] dark:focus:border-[#40d195] focus:ring-2 focus:ring-[#23a26d]/15 resize-y transition" />
							<div class="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
								<label class="flex items-center gap-2.5 min-h-[44px] sm:min-h-[36px] text-xs sm:text-sm text-neutral-600 dark:text-neutral-400 cursor-pointer select-none">
									<input v-model="isCustomerNote" type="checkbox" class="w-4 h-4 rounded shrink-0 accent-[#23a26d]" />
									<span>یادداشت برای مشتری (قابل مشاهده در سیستم مشتری)</span>
								</label>
								<button
									type="submit"
									:disabled="isAddingNote || !newNoteText.trim()"
									class="inline-flex items-center justify-center gap-2 w-full sm:w-auto min-h-[44px] sm:min-h-[40px] px-5 py-2 rounded-xl text-sm font-semibold bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-950 hover:opacity-90 active:scale-[0.99] transition disabled:opacity-40 shrink-0">
									<UIcon v-if="isAddingNote" name="i-svg-spinners-90-ring-with-bg" size="15" aria-hidden="true" />
									<span>ثبت یادداشت</span>
								</button>
							</div>
						</form>

						<!-- Timeline List -->
						<ol v-if="order.notes.length" class="relative space-y-3 pt-2 pr-4 border-r-2 border-neutral-200/80 dark:border-neutral-800">
							<li
								v-for="n in order.notes"
								:key="n.id"
								class="relative">
								<span
									:class="[
										'absolute -right-[21px] top-4 w-2.5 h-2.5 rounded-full ring-4 ring-white dark:ring-neutral-900',
										n.customer_note ? 'bg-blue-500' : 'bg-neutral-400 dark:bg-neutral-600',
									]"
									aria-hidden="true" />
								<div
									:class="[
										'p-3.5 rounded-xl text-xs sm:text-sm border space-y-2 min-w-0',
										n.customer_note
											? 'bg-blue-500/5 border-blue-500/20'
											: 'bg-neutral-50 dark:bg-neutral-800/60 border-neutral-200/70 dark:border-neutral-800',
									]">
									<p class="text-neutral-800 dark:text-neutral-200 leading-6 break-words">
										{{ n.content }}
									</p>
									<div class="flex flex-wrap items-center gap-1.5 text-[11px] text-neutral-500 dark:text-neutral-400">
										<span class="tabular-nums">{{ formatJalaliDate(n.date_created) }}</span>
										<span
											v-if="n.added_by"
											class="inline-flex items-center px-2 py-0.5 rounded-full bg-neutral-200/70 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 font-semibold">
											{{ n.added_by }}
										</span>
										<span
											v-if="n.customer_note"
											class="inline-flex items-center px-2 py-0.5 rounded-full bg-blue-500/15 text-blue-700 dark:text-blue-300 font-semibold">
											یادداشت مشتری
										</span>
									</div>
								</div>
							</li>
						</ol>

						<p v-else class="text-xs sm:text-sm text-neutral-400 py-4 text-center">
							یادداشتی برای این سفارش ثبت نشده است.
						</p>
					</section>
				</div>
			</div>
		</div>

		<!-- Print-Only Shipping Label / Packing Slip -->
		<div class="hidden print:block p-6 text-black bg-white space-y-6" dir="rtl">
			<div class="border-2 border-black rounded-xl p-5 space-y-4">
				<div class="flex justify-between items-center border-b-2 border-black pb-3">
					<div>
						<div class="text-lg font-bold">{{ site.name }}</div>
						<div class="text-xs">تلفن پشتیبانی: {{ site.phone }}</div>
					</div>
					<div class="text-left">
						<div class="text-base font-bold">سفارش #{{ toPersianDigits(order.number) }}</div>
						<div class="text-xs">{{ formatJalaliDate(order.date_created) }}</div>
					</div>
				</div>

				<div v-if="shippingRecipient" class="space-y-1.5 text-sm">
					<div class="font-bold">گیرنده: {{ shippingRecipient.name }}</div>
					<div>تلفن: {{ shippingRecipient.phone }}</div>
					<div>
						نشانی: {{ shippingRecipient.state }}، {{ shippingRecipient.city }}،
						{{ shippingRecipient.address_1 }}
					</div>
					<div>کد پستی: {{ shippingRecipient.postcode }}</div>
				</div>

				<div class="border-t border-black pt-3">
					<div class="font-bold text-sm mb-2">اقلام مرسوله:</div>
					<table class="w-full text-xs border-collapse">
						<thead>
							<tr class="border-b border-black text-right">
								<th class="py-1">کالا</th>
								<th class="py-1">کد</th>
								<th class="py-1">تعداد</th>
							</tr>
						</thead>
						<tbody>
							<tr
								v-for="item in order.line_items"
								:key="item.id"
								class="border-b border-neutral-300">
								<td class="py-1.5">{{ item.name }}</td>
								<td class="py-1.5 font-mono">{{ item.sku || "-" }}</td>
								<td class="py-1.5">{{ formatAdminNumber(item.quantity) }}</td>
							</tr>
						</tbody>
					</table>
				</div>
			</div>
		</div>
	</template>
</template>
