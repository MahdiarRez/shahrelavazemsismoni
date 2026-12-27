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
		:ui="{
			width: 'w-full sm:max-w-md',
			rounded: 'rounded-3xl',
			background: 'bg-white dark:bg-neutral-900',
			ring: 'ring-1 ring-neutral-200 dark:ring-neutral-800',
			shadow: 'shadow-xl',
			overlay: {
				background: 'bg-black/50 backdrop-blur-sm',
			},
			container: 'items-center',
		}">
		<div
			v-if="product"
			class="p-5 space-y-4 text-right"
			dir="rtl">
			<div class="flex items-start justify-between gap-2">
				<div>
					<h3 class="text-base font-bold">ویرایش سریع محصول</h3>
					<p class="text-xs text-neutral-500 mt-0.5 line-clamp-1">{{ product.name }}</p>
				</div>
				<button
					type="button"
					aria-label="بستن"
					:disabled="isSaving"
					@click="emit('close')"
					class="p-1.5 rounded-xl hover:bg-neutral-100 dark:hover:bg-neutral-800 disabled:opacity-50">
					<UIcon name="i-iconamoon-close-bold" size="18" />
				</button>
			</div>

			<form class="space-y-3.5" @submit.prevent="handleSave">
				<div>
					<label class="block text-xs font-semibold mb-1">وضعیت انتشار</label>
					<select
						v-model="form.status"
						class="w-full h-10 px-3 rounded-xl text-sm bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 outline-none">
						<option value="publish">منتشر شده (نمایش در فروشگاه)</option>
						<option value="draft">پیش‌نویس (مخفی)</option>
						<option value="pending">در انتظار بررسی</option>
						<option value="private">خصوصی</option>
					</select>
				</div>

				<template v-if="product.type === 'simple'">
					<div class="grid grid-cols-2 gap-2.5">
						<div>
							<label class="block text-xs font-semibold mb-1">قیمت عادی (تومان)</label>
							<input
								v-model="form.regularPriceToman"
								type="text"
								inputmode="numeric"
								dir="ltr"
								class="w-full h-10 px-3 rounded-xl text-sm bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 outline-none font-mono" />
						</div>
						<div>
							<label class="block text-xs font-semibold mb-1">فروش ویژه (تومان)</label>
							<input
								v-model="form.salePriceToman"
								type="text"
								inputmode="numeric"
								dir="ltr"
								placeholder="خالی = بدون تخفیف"
								class="w-full h-10 px-3 rounded-xl text-sm bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 outline-none font-mono" />
						</div>
					</div>
					<p v-if="form.regularPriceToman" class="text-[11px] text-neutral-500">
						نمایش در سایت: {{ formatToman(form.regularPriceToman) }} تومان
					</p>

					<label class="flex items-center gap-2 text-xs font-medium cursor-pointer">
						<input v-model="form.manageStock" type="checkbox" class="rounded" />
						<span>مدیریت تعداد موجودی انبار</span>
					</label>

					<div v-if="form.manageStock">
						<label class="block text-xs font-semibold mb-1">تعداد موجودی</label>
						<input
							v-model="form.stockQuantity"
							type="text"
							inputmode="numeric"
							dir="ltr"
							class="w-full h-10 px-3 rounded-xl text-sm bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 outline-none font-mono" />
					</div>
					<div v-else>
						<label class="block text-xs font-semibold mb-1">وضعیت موجودی</label>
						<select
							v-model="form.stockStatus"
							class="w-full h-10 px-3 rounded-xl text-sm bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 outline-none">
							<option value="instock">موجود</option>
							<option value="outofstock">ناموجود</option>
							<option value="onbackorder">پیش‌خرید</option>
						</select>
					</div>
				</template>

				<div
					v-else
					class="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-700 dark:text-amber-300">
					این کالا متغیر است. برای ویرایش قیمت یا موجودی هر تنوع، وارد صفحه ویرایش کامل کالا شوید.
				</div>

				<div class="flex items-center justify-end gap-2 pt-2">
					<button
						type="button"
						:disabled="isSaving"
						@click="emit('close')"
						class="px-4 py-2 rounded-xl text-xs font-medium bg-neutral-100 dark:bg-neutral-800 disabled:opacity-50">
						انصراف
					</button>
					<button
						type="submit"
						:disabled="isSaving"
						class="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl text-xs font-semibold bg-[#23a26d] dark:bg-[#40d195] text-white dark:text-black disabled:opacity-50">
						<UIcon v-if="isSaving" name="i-svg-spinners-90-ring-with-bg" size="15" />
						<span>ذخیره تغییرات</span>
					</button>
				</div>
			</form>
		</div>
	</UModal>
</template>
