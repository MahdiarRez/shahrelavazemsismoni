<script setup lang="ts">
import { useClipboard } from "@vueuse/core";
import { push } from "notivue";
import { formatJalaliDate, toPersianDigits } from "~~/shared/helpers";
import type { AdminOrderDetail, UpdateOrderPayload } from "~~/shared/types/admin";
import { storePriceToFormattedToman } from "~~/shared/utils/adminCurrency";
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
const isStatusChanged = computed(() => Boolean(order.value && statusInput.value && statusInput.value !== order.value.status));
const isDestructiveTargetStatus = computed(() => DESTRUCTIVE_ORDER_STATUSES.has(statusInput.value));

const newNoteText = ref("");
const isCustomerNote = ref(false);
const isAddingNote = ref(false);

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

async function copyText(text: string, label: string) {
	if (!text) return;
	if (!isClipboardSupported.value) {
		push.error("مرورگر شما از کپی خودکار پشتیبانی نمی‌کند");
		return;
	}
	try {
		await copy(text);
		push.success(`${label} کپی شد`);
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
	<div v-if="pending && !order" class="h-80 rounded-3xl bg-neutral-200/70 dark:bg-neutral-800/70 animate-pulse" />

	<div
		v-else-if="error && !order"
		class="p-6 rounded-3xl bg-red-500/10 border border-red-500/20 text-center space-y-3">
		<p class="text-sm font-medium text-red-600 dark:text-red-400">
			سفارش یافت نشد یا خطایی در دریافت اطلاعات رخ داد.
		</p>
		<button
			type="button"
			@click="refresh()"
			class="px-4 py-2 rounded-xl bg-red-600 text-white text-xs font-semibold">
			تلاش مجدد
		</button>
	</div>

	<template v-else-if="order">
		<!-- Screen View -->
		<div class="print:hidden space-y-6">
			<!-- Header -->
			<div
				class="bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-3xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
				<div class="flex items-center gap-3">
					<NuxtLink
						:to="localePath('/admin/orders')"
						class="w-9 h-9 rounded-xl bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 flex items-center justify-center transition">
						<UIcon name="i-iconamoon-arrow-right-2-bold" size="18" />
					</NuxtLink>
					<div>
						<div class="flex items-center gap-2.5 flex-wrap">
							<h1 class="text-lg sm:text-xl font-bold">
								سفارش #{{ toPersianDigits(order.number) }}
							</h1>
							<AdminOrderStatusBadge :status="order.status" />
						</div>
						<p class="text-xs text-neutral-500 mt-0.5">
							ثبت‌شده در {{ formatJalaliDate(order.date_created) }}
						</p>
					</div>
				</div>

				<button
					type="button"
					@click="printPackingSlip"
					class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-neutral-900 dark:bg-white text-white dark:text-black hover:opacity-90 transition">
					<UIcon name="i-iconamoon-printer-duotone" size="16" />
					<span>چاپ برچسب ارسال / فاکتور</span>
				</button>
			</div>

			<div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
				<!-- Left/Main Column -->
				<div class="lg:col-span-8 space-y-6">
					<!-- Items -->
					<div
						class="bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-3xl p-5 space-y-4">
						<h2 class="text-base font-bold">اقلام سفارش</h2>
						<div class="divide-y divide-neutral-100 dark:divide-neutral-800">
							<div
								v-for="item in order.line_items"
								:key="item.id"
								class="py-3 flex items-center justify-between gap-3">
								<div class="flex items-center gap-3 min-w-0">
									<img
										v-if="item.image"
										:src="item.image"
										:alt="item.name"
										class="w-14 h-16 rounded-xl object-cover bg-neutral-100 shrink-0" />
									<div
										v-else
										class="w-14 h-16 rounded-xl bg-neutral-100 dark:bg-neutral-800 flex items-center justify-center shrink-0">
										<UIcon name="i-iconamoon-box-duotone" size="20" class="text-neutral-400" />
									</div>

									<div class="min-w-0 space-y-1">
										<div class="text-sm font-semibold">{{ item.name }}</div>
										<div
											v-if="item.attributes?.length"
											class="flex flex-wrap gap-1.5">
											<span
												v-for="attr in item.attributes"
												:key="attr.key"
												class="px-2 py-0.5 rounded-lg bg-neutral-100 dark:bg-neutral-800 text-[11px]">
												{{ attr.key }}: {{ attr.value }}
											</span>
										</div>
										<div class="text-[11px] text-neutral-400 font-mono">
											SKU: {{ item.sku || "-" }}
										</div>
									</div>
								</div>

								<div class="text-left shrink-0 space-y-0.5">
									<div class="text-xs text-neutral-500">
										{{ toPersianDigits(item.quantity) }} عدد
									</div>
									<div class="text-sm font-bold">
										{{ storePriceToFormattedToman(item.total, currency) }} تومان
									</div>
								</div>
							</div>
						</div>

						<!-- Totals -->
						<div
							class="pt-4 border-t border-neutral-200/70 dark:border-neutral-800 space-y-2 text-sm">
							<div class="flex justify-between text-xs text-neutral-500">
								<span>جمع اقلام:</span>
								<span>{{ storePriceToFormattedToman(order.subtotal, currency) }} تومان</span>
							</div>
							<div
								v-if="Number(order.shipping_total) > 0"
								class="flex justify-between text-xs text-neutral-500">
								<span>هزینه ارسال:</span>
								<span>{{ storePriceToFormattedToman(order.shipping_total, currency) }} تومان</span>
							</div>
							<div
								v-if="Number(order.discount_total) > 0"
								class="flex justify-between text-xs text-red-500">
								<span>تخفیف:</span>
								<span>-{{ storePriceToFormattedToman(order.discount_total, currency) }} تومان</span>
							</div>
							<div class="flex justify-between text-base font-bold pt-1">
								<span>مبلغ نهایی پرداخت‌شده:</span>
								<span class="text-emerald-600 dark:text-emerald-400">
									{{ storePriceToFormattedToman(order.total, currency) }} تومان
								</span>
							</div>
						</div>
					</div>

					<!-- Customer & Shipping Info -->
					<div
						v-if="shippingRecipient"
						class="bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-3xl p-5 space-y-4">
						<div class="flex items-center justify-between">
							<h2 class="text-base font-bold">مشخصات گیرنده و ارسال</h2>
							<button
								type="button"
								@click="
									copyText(
										`${shippingRecipient.name}\n${shippingRecipient.phone}\n${shippingRecipient.state}، ${shippingRecipient.city}، ${shippingRecipient.address_1}\nکد پستی: ${shippingRecipient.postcode}`,
										'مشخصات ارسال',
									)
								"
								class="px-3 py-1 rounded-xl text-xs font-medium bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800">
								کپی کامل آدرس
							</button>
						</div>

						<div class="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
							<div class="p-3 rounded-2xl bg-neutral-50 dark:bg-neutral-800/60">
								<div class="text-[11px] text-neutral-500 mb-1">نام گیرنده</div>
								<div class="font-semibold">{{ shippingRecipient.name || "-" }}</div>
							</div>

							<div class="p-3 rounded-2xl bg-neutral-50 dark:bg-neutral-800/60 flex items-center justify-between">
								<div>
									<div class="text-[11px] text-neutral-500 mb-1">شماره همراه</div>
									<a
										:href="`tel:${shippingRecipient.phone}`"
										dir="ltr"
										class="font-mono font-semibold text-blue-600 dark:text-blue-400">
										{{ shippingRecipient.phone || "-" }}
									</a>
								</div>
								<button
									type="button"
									@click="copyText(shippingRecipient.phone, 'شماره تماس')"
									class="text-xs text-neutral-500 hover:text-neutral-800">
									کپی
								</button>
							</div>

							<div class="sm:col-span-2 p-3 rounded-2xl bg-neutral-50 dark:bg-neutral-800/60 space-y-1">
								<div class="text-[11px] text-neutral-500">آدرس پستی</div>
								<div class="font-medium leading-6">
									{{ shippingRecipient.state }}، {{ shippingRecipient.city }}،
									{{ shippingRecipient.address_1 }}
								</div>
								<div class="text-xs text-neutral-500 flex items-center gap-2 pt-1">
									<span>کد پستی:</span>
									<span dir="ltr" class="font-mono font-semibold text-neutral-800 dark:text-neutral-200">
										{{ shippingRecipient.postcode || "-" }}
									</span>
									<button
										v-if="shippingRecipient.postcode"
										type="button"
										@click="copyText(shippingRecipient.postcode, 'کد پستی')"
										class="text-blue-600 dark:text-blue-400">
										کپی
									</button>
								</div>
							</div>
						</div>

						<div
							v-if="order.customer_note"
							class="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-xs">
							<span class="font-bold">توضیح مشتری: </span>
							<span>{{ order.customer_note }}</span>
						</div>
					</div>

					<!-- Notes Timeline -->
					<div
						class="bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-3xl p-5 space-y-4">
						<h2 class="text-base font-bold">یادداشت‌ها و تاریخچه سفارش</h2>

						<form class="space-y-2.5" @submit.prevent="handleAddNote">
							<textarea
								v-model="newNoteText"
								rows="2"
								placeholder="یادداشت جدید بنویسید..."
								class="w-full p-3 rounded-2xl text-xs sm:text-sm bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 outline-none resize-none" />
							<div class="flex flex-wrap items-center justify-between gap-2">
								<label class="flex items-center gap-2 text-xs text-neutral-600 dark:text-neutral-400 cursor-pointer">
									<input v-model="isCustomerNote" type="checkbox" class="rounded" />
									<span>یادداشت برای مشتری (قابل مشاهده در سیستم مشتری)</span>
								</label>
								<button
									type="submit"
									:disabled="isAddingNote || !newNoteText.trim()"
									class="px-4 py-1.5 rounded-xl text-xs font-semibold bg-neutral-900 dark:bg-white text-white dark:text-black disabled:opacity-40">
									ثبت یادداشت
								</button>
							</div>
						</form>

						<div v-if="order.notes.length" class="space-y-2.5 pt-2">
							<div
								v-for="n in order.notes"
								:key="n.id"
								:class="[
									'p-3 rounded-2xl text-xs border',
									n.customer_note
										? 'bg-blue-500/5 border-blue-500/20'
										: 'bg-neutral-50 dark:bg-neutral-800/60 border-neutral-200/70 dark:border-neutral-800',
								]">
								<p class="leading-5">{{ n.content }}</p>
								<div class="text-[10px] text-neutral-400 mt-1 flex items-center gap-2 flex-wrap">
									<span>{{ formatJalaliDate(n.date_created) }}</span>
									<span v-if="n.added_by">• {{ n.added_by }}</span>
									<span v-if="n.customer_note">• یادداشت مشتری</span>
								</div>
							</div>
						</div>
					</div>
				</div>

				<!-- Right Column: Tracking, Status, Payment -->
				<div class="lg:col-span-4 space-y-6">
					<!-- Post Tracking Code Card -->
					<div
						class="bg-white dark:bg-neutral-900 border border-emerald-500/30 rounded-3xl p-5 space-y-3.5 shadow-sm">
						<div class="flex items-center gap-2">
							<UIcon
								name="i-iconamoon-delivery-fast-duotone"
								size="22"
								class="text-[#23a26d] dark:text-[#40d195]" />
							<h2 class="text-base font-bold">کد رهگیری پست / تیپاکس</h2>
						</div>
						<p class="text-[11px] text-neutral-500 leading-5">
							با ذخیره این کد، وضعیت سفارش در صفحه «پیگیری سفارش» مشتری به «تحویل به پست» تغییر می‌کند.
						</p>

						<input
							v-model="trackingInput"
							type="text"
							dir="ltr"
							placeholder="مثلاً 123456789012345678901234"
							class="w-full h-11 px-3 rounded-xl text-sm font-mono bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 outline-none focus:border-[#23a26d]" />

						<label class="flex items-center gap-2 text-xs text-neutral-600 dark:text-neutral-400 cursor-pointer">
							<input v-model="completeOnTracking" type="checkbox" class="rounded" />
							<span>پس از ثبت کد، وضعیت سفارش را «تکمیل‌شده» کن</span>
						</label>

						<button
							type="button"
							:disabled="isSavingTracking || isSavingStatus"
							@click="saveTrackingCode()"
							class="w-full h-10 rounded-xl bg-[#23a26d] dark:bg-[#40d195] text-white dark:text-black text-xs font-semibold flex items-center justify-center gap-1.5 hover:brightness-110 transition disabled:opacity-50">
							<UIcon v-if="isSavingTracking" name="i-svg-spinners-90-ring-with-bg" size="16" />
							<span>ذخیره کد رهگیری</span>
						</button>
					</div>

					<!-- Order Status Card -->
					<div
						class="bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-3xl p-5 space-y-3.5">
						<h2 class="text-base font-bold">تغییر وضعیت سفارش</h2>

						<select
							v-model="statusInput"
							:disabled="isSavingStatus || isSavingTracking"
							class="w-full h-10 px-3 rounded-xl text-xs sm:text-sm bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 outline-none disabled:opacity-50">
							<option
								v-for="opt in ADMIN_ORDER_STATUS_OPTIONS"
								:key="opt.value"
								:value="opt.value">
								{{ opt.label }}
							</option>
						</select>

						<input
							v-model="statusNoteInput"
							type="text"
							:disabled="!isStatusChanged || isSavingStatus || isSavingTracking"
							placeholder="توضیح تغییر وضعیت (اختیاری)"
							class="w-full h-10 px-3 rounded-xl text-xs bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 outline-none disabled:opacity-50" />

						<div
							v-if="showStatusConfirm"
							class="p-3 rounded-2xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 space-y-2.5">
							<p class="text-xs font-medium text-red-700 dark:text-red-300 leading-5">
								تغییر وضعیت به «{{ statusInput === "cancelled" ? "لغو شده" : "مرجوع شده" }}» ممکن است موجودی انبار را بازگرداند و اعلان سیستم ارسال کند. ادامه می‌دهید؟
							</p>
							<div class="flex items-center gap-2">
								<button
									type="button"
									:disabled="isSavingStatus"
									@click="executeStatusUpdate()"
									class="flex-1 h-9 rounded-xl bg-red-600 text-white text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50">
									<UIcon v-if="isSavingStatus" name="i-svg-spinners-90-ring-with-bg" size="14" />
									<span>بله، تغییر وضعیت</span>
								</button>
								<button
									type="button"
									:disabled="isSavingStatus"
									@click="showStatusConfirm = false"
									class="px-3 h-9 rounded-xl bg-neutral-200 dark:bg-neutral-800 text-xs font-medium disabled:opacity-50">
									انصراف
								</button>
							</div>
						</div>

						<button
							v-else
							type="button"
							:disabled="!isStatusChanged || isSavingStatus || isSavingTracking"
							@click="requestStatusUpdate()"
							class="w-full h-10 rounded-xl bg-neutral-900 dark:bg-white text-white dark:text-black text-xs font-semibold flex items-center justify-center gap-1.5 hover:opacity-90 transition disabled:opacity-50">
							<UIcon v-if="isSavingStatus" name="i-svg-spinners-90-ring-with-bg" size="16" />
							<span>بروزرسانی وضعیت</span>
						</button>
					</div>

					<!-- Payment Details -->
					<div
						class="bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-3xl p-5 space-y-2.5 text-xs">
						<h2 class="text-base font-bold mb-1">اطلاعات پرداخت</h2>
						<div class="flex justify-between">
							<span class="text-neutral-500">درگاه پرداخت:</span>
							<span class="font-semibold">{{ order.payment_method_title || order.payment_method }}</span>
						</div>
						<div class="flex justify-between">
							<span class="text-neutral-500">کد پیگیری تراکنش:</span>
							<span dir="ltr" class="font-mono font-semibold">{{ order.transaction_id || "-" }}</span>
						</div>
						<div v-if="order.bitpay_id_get" class="flex justify-between">
							<span class="text-neutral-500">شناسه بیت‌پی (id_get):</span>
							<span dir="ltr" class="font-mono">{{ order.bitpay_id_get }}</span>
						</div>
					</div>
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
								<td class="py-1.5">{{ toPersianDigits(item.quantity) }}</td>
							</tr>
						</tbody>
					</table>
				</div>
			</div>
		</div>
	</template>
</template>
