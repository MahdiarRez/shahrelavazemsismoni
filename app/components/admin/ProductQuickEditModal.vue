<script setup lang="ts">
import { push } from "notivue";
import type {
	AdminProduct,
	AdminProductStatus,
	AdminStockStatus,
	UpdateProductPayload,
} from "~~/shared/types/admin";
import {
	formatToman,
	storePriceToTomanNumber,
	tomanInputToStorePrice,
} from "~~/shared/utils/adminCurrency";
import AdminNumberInput from "./NumberInput.vue";

const props = defineProps<{
	product: AdminProduct | null;
	currency: string;
}>();

const emit = defineEmits<{
	close: [];
	updated: [product: AdminProduct];
}>();

const { adminFetch, notifyError } = useAdminApi();
const isSaving = ref(false);

const isOpen = computed({
	get: () => Boolean(props.product),
	set: (val: boolean) => {
		if (!val && !isSaving.value) emit("close");
	},
});

const form = reactive({
	status: "publish" as AdminProductStatus,
	regularPriceToman: "",
	salePriceToman: "",
	stockStatus: "instock" as AdminStockStatus,
	manageStock: false,
	stockQuantity: "",
});

function normalizeProductStatus(status: string | undefined): AdminProductStatus {
	if (
		status === "publish" ||
		status === "draft" ||
		status === "pending" ||
		status === "private"
	) {
		return status;
	}
	return "publish";
}

function normalizeStockStatus(status: string | undefined): AdminStockStatus {
	if (status === "instock" || status === "outofstock" || status === "onbackorder") {
		return status;
	}
	return "instock";
}

watch(
	() => props.product,
	(p) => {
		if (!p) return;
		form.status = normalizeProductStatus(p.status);
		const reg = storePriceToTomanNumber(p.regular_price, props.currency);
		const sale = storePriceToTomanNumber(p.sale_price, props.currency);
		form.regularPriceToman = reg !== null && reg > 0 ? String(reg) : "";
		form.salePriceToman = sale !== null && sale > 0 ? String(sale) : "";
		form.stockStatus = normalizeStockStatus(p.stock_status);
		form.manageStock = Boolean(p.manage_stock);
		form.stockQuantity = p.stock_quantity !== null && p.stock_quantity !== undefined ? String(p.stock_quantity) : "";
	},
	{ immediate: true },
);

async function handleSave() {
	if (!props.product || isSaving.value) return;
	isSaving.value = true;

	try {
		const payload: UpdateProductPayload = {
			status: form.status,
		};

		if (props.product.type === "simple") {
			payload.regular_price = tomanInputToStorePrice(form.regularPriceToman, props.currency);
			payload.sale_price = tomanInputToStorePrice(form.salePriceToman, props.currency);
			payload.manage_stock = form.manageStock;
			if (form.manageStock) {
				payload.stock_quantity = form.stockQuantity === "" ? 0 : form.stockQuantity;
			} else {
				payload.stock_status = form.stockStatus;
			}
		}

		const res = await adminFetch<{ product: AdminProduct }>(
			`/api/admin/products/${props.product.id}`,
			{
				method: "PATCH",
				body: payload,
			},
		);

		push.success("تغییرات سریع ذخیره شد");
		emit("updated", res.product);
		emit("close");
	} catch (err) {
		notifyError(err, "خطا در ویرایش سریع محصول");
	} finally {
		isSaving.value = false;
	}
}
</script>

<template>
	<UModal
		v-model="isOpen"
		:prevent-close="isSaving"
		:ui="{
			wrapper: 'relative z-50',
			container: 'flex min-h-full items-end sm:items-center justify-center text-center',
			padding: 'p-0 sm:p-4',
			margin: 'm-0 sm:my-8',
			width: 'w-full max-w-lg',
			rounded: 'rounded-t-2xl sm:rounded-2xl',
			background: 'bg-white dark:bg-neutral-900',
			ring: 'ring-1 ring-neutral-200/80 dark:ring-neutral-800',
			shadow: 'shadow-xl',
			overlay: {
				background: 'bg-black/50 backdrop-blur-sm',
			},
		}">
		<form
			v-if="product"
			class="flex flex-col w-full max-h-[90dvh] overflow-hidden text-right"
			dir="rtl"
			@submit.prevent="handleSave">
			<!-- Mobile Bottom Sheet Drag Handle Pill -->
			<div class="sm:hidden flex justify-center pt-2.5 pb-1 shrink-0" aria-hidden="true">
				<span class="w-10 h-1 rounded-full bg-neutral-300 dark:bg-neutral-700" />
			</div>

			<!-- Sticky Header -->
			<div class="shrink-0 flex items-start justify-between gap-3 px-4 py-3 sm:px-5 sm:py-4 border-b border-neutral-100 dark:border-neutral-800">
				<div class="min-w-0 flex-1">
					<h3 class="text-sm sm:text-base font-bold text-neutral-900 dark:text-neutral-100">
						ویرایش سریع محصول
					</h3>
					<p class="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5 line-clamp-1">
						{{ product.name }}
					</p>
				</div>
				<button
					type="button"
					aria-label="بستن"
					:disabled="isSaving"
					@click="emit('close')"
					class="min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-[36px] rounded-xl flex items-center justify-center text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition disabled:opacity-50 shrink-0 -ml-1">
					<UIcon name="i-iconamoon-close-bold" size="19" aria-hidden="true" />
				</button>
			</div>

			<!-- Scrollable Body -->
			<div class="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-4">
				<div class="space-y-1.5">
					<label
						for="quick-edit-status"
						class="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
						وضعیت انتشار
					</label>
					<select
						id="quick-edit-status"
						v-model="form.status"
						:disabled="isSaving"
						class="w-full min-h-[44px] h-11 sm:h-10 px-3.5 rounded-xl text-base sm:text-sm bg-neutral-50 dark:bg-neutral-800/80 border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 outline-none focus:bg-white dark:focus:bg-neutral-900 focus:border-[#23a26d] dark:focus:border-[#40d195] focus:ring-2 focus:ring-[#23a26d]/15 transition disabled:opacity-60">
						<option value="publish">منتشر شده (نمایش در فروشگاه)</option>
						<option value="draft">پیش‌نویس (مخفی)</option>
						<option value="pending">در انتظار بررسی</option>
						<option value="private">خصوصی</option>
					</select>
				</div>

				<template v-if="product.type === 'simple'">
					<div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
						<div class="space-y-1.5 min-w-0">
							<label
								for="quick-edit-regular-price"
								class="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
								قیمت عادی (تومان)
							</label>
							<AdminNumberInput
								id="quick-edit-regular-price"
								v-model="form.regularPriceToman"
								:disabled="isSaving"
								placeholder="مثلاً 1,250,000" />
						</div>
						<div class="space-y-1.5 min-w-0">
							<label
								for="quick-edit-sale-price"
								class="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
								فروش ویژه (تومان)
							</label>
							<AdminNumberInput
								id="quick-edit-sale-price"
								v-model="form.salePriceToman"
								:disabled="isSaving"
								placeholder="خالی = بدون تخفیف" />
						</div>
					</div>

					<p v-if="form.regularPriceToman" class="text-xs text-neutral-500 dark:text-neutral-400 tabular-nums">
						نمایش در سایت:
						<span dir="ltr" class="inline-block font-semibold text-neutral-700 dark:text-neutral-200 tabular-nums mx-1">
							{{ formatToman(form.regularPriceToman) }}
						</span>
						تومان
					</p>

					<label class="flex items-center gap-2.5 min-h-[44px] sm:min-h-[36px] text-xs sm:text-sm font-semibold text-neutral-800 dark:text-neutral-200 cursor-pointer select-none">
						<input
							v-model="form.manageStock"
							type="checkbox"
							:disabled="isSaving"
							class="w-4 h-4 rounded shrink-0 accent-[#23a26d]" />
						<span>مدیریت تعداد موجودی انبار</span>
					</label>

					<div v-if="form.manageStock" class="space-y-1.5">
						<label
							for="quick-edit-stock-qty"
							class="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
							تعداد موجودی
						</label>
						<div class="flex items-center gap-2">
							<button
								type="button"
								aria-label="کاهش یک عدد از موجودی"
								:disabled="isSaving || Number(form.stockQuantity || 0) <= 0"
								@click="form.stockQuantity = String(Math.max(0, Number(form.stockQuantity || 0) - 1))"
								class="min-h-[44px] min-w-[44px] sm:min-h-[40px] sm:min-w-[40px] rounded-xl bg-neutral-100 hover:bg-neutral-200/80 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-800 dark:text-neutral-100 flex items-center justify-center transition disabled:opacity-40 shrink-0">
								<UIcon name="i-iconamoon-sign-minus-bold" size="16" aria-hidden="true" />
							</button>
							<div class="flex-1 min-w-0">
								<AdminNumberInput
									id="quick-edit-stock-qty"
									v-model="form.stockQuantity"
									aria-describedby="quick-edit-stock-hint"
									:disabled="isSaving"
									placeholder="مثلاً 10" />
							</div>
							<button
								type="button"
								aria-label="افزایش یک عدد به موجودی"
								:disabled="isSaving"
								@click="form.stockQuantity = String(Math.max(0, Number(form.stockQuantity || 0)) + 1)"
								class="min-h-[44px] min-w-[44px] sm:min-h-[40px] sm:min-w-[40px] rounded-xl bg-neutral-100 hover:bg-neutral-200/80 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-800 dark:text-neutral-100 flex items-center justify-center transition disabled:opacity-40 shrink-0">
								<UIcon name="i-iconamoon-sign-plus-bold" size="16" aria-hidden="true" />
							</button>
						</div>
						<p
							id="quick-edit-stock-hint"
							class="text-[11px] text-neutral-500 dark:text-neutral-400 leading-relaxed">
							موجودی کمتر از ۱۰ عدد در سایت نمایش داده می‌شود؛ عدد ۰ کالا را خودکار ناموجود می‌کند.
						</p>
					</div>
					<div v-else class="space-y-1.5">
						<label
							for="quick-edit-stock-status"
							class="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
							وضعیت موجودی
						</label>
						<select
							id="quick-edit-stock-status"
							v-model="form.stockStatus"
							:disabled="isSaving"
							class="w-full min-h-[44px] h-11 sm:h-10 px-3.5 rounded-xl text-base sm:text-sm bg-neutral-50 dark:bg-neutral-800/80 border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 outline-none focus:bg-white dark:focus:bg-neutral-900 focus:border-[#23a26d] dark:focus:border-[#40d195] focus:ring-2 focus:ring-[#23a26d]/15 transition disabled:opacity-60">
							<option value="instock">موجود</option>
							<option value="outofstock">ناموجود</option>
							<option value="onbackorder">پیش‌خرید</option>
						</select>
					</div>
				</template>

				<div
					v-else
					class="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs sm:text-sm text-amber-800 dark:text-amber-300 leading-relaxed">
					این کالا متغیر است. برای ویرایش قیمت یا موجودی هر تنوع، وارد صفحه ویرایش کامل کالا شوید.
				</div>
			</div>

			<!-- Sticky Save/Cancel Footer with Safe-Area Clearance -->
			<div class="shrink-0 flex items-center justify-end gap-2.5 px-4 pt-3 pb-[max(0.875rem,env(safe-area-inset-bottom))] sm:px-5 sm:py-4 border-t border-neutral-100 dark:border-neutral-800 bg-white dark:bg-neutral-900">
				<button
					type="button"
					:disabled="isSaving"
					@click="emit('close')"
					class="flex-1 sm:flex-none inline-flex items-center justify-center min-h-[44px] sm:min-h-[40px] px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-neutral-100 hover:bg-neutral-200/80 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-800 dark:text-neutral-200 transition disabled:opacity-50">
					انصراف
				</button>
				<button
					type="submit"
					:disabled="isSaving"
					class="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 min-h-[44px] sm:min-h-[40px] px-5 py-2 rounded-xl text-sm font-semibold bg-[#23a26d] dark:bg-[#40d195] text-white dark:text-neutral-950 hover:brightness-105 active:scale-[0.99] transition disabled:opacity-50">
					<UIcon v-if="isSaving" name="i-svg-spinners-90-ring-with-bg" size="16" aria-hidden="true" />
					<span>ذخیره تغییرات</span>
				</button>
			</div>
		</form>
	</UModal>
</template>
