<script setup lang="ts">
import { push } from "notivue";
import type {
	AdminImage,
	AdminMetaResponse,
	AdminProduct,
	AdminProductStatus,
	AdminStockStatus,
	CreateProductPayload,
} from "~~/shared/types/admin";
import {
	formatToman,
	storePriceToTomanNumber,
	tomanInputToStorePrice,
} from "~~/shared/utils/adminCurrency";
import type {
	EditableAttribute,
	EditableVariation,
} from "./VariationsEditor.vue";

const props = defineProps<{
	initialProduct?: AdminProduct | null;
	meta: AdminMetaResponse;
}>();

const emit = defineEmits<{
	saved: [product: AdminProduct];
	deleted: [id: number];
}>();

const { adminFetch, notifyError } = useAdminApi();
const localePath = useLocalePath();

const isEdit = computed(() => Boolean(props.initialProduct?.id));
const currency = computed(() => props.meta.currency || "IRR");
const isRial = computed(() => (currency.value || "IRR").toUpperCase() === "IRR");

const isSaving = ref(false);
const isDeleting = ref(false);
const isUploadingMedia = ref(false);
const showDeleteConfirm = ref(false);
const pendingVariationDeleteCount = ref(0);
const categorySearch = ref("");

const form = reactive({
	name: "",
	sku: "",
	type: "simple" as "simple" | "variable",
	status: "publish" as "publish" | "draft" | "pending" | "private",
	featured: false,
	shortDescription: "",
	description: "",
	regularPriceToman: "",
	salePriceToman: "",
	manageStock: true,
	stockQuantity: "1",
	stockStatus: "instock" as "instock" | "outofstock" | "onbackorder",
	categoryIds: [] as number[],
	mainImage: null as AdminImage | null,
	galleryImages: [] as AdminImage[],
	attributes: [] as EditableAttribute[],
	variations: [] as EditableVariation[],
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

function populateFromProduct(p: AdminProduct) {
	form.name = p.name || "";
	form.sku = p.sku || "";
	form.type = p.type === "variable" ? "variable" : "simple";
	pendingVariationDeleteCount.value = 0;
	form.status = normalizeProductStatus(p.status);
	form.featured = Boolean(p.featured);
	form.shortDescription = p.short_description || "";
	form.description = p.description || "";

	const reg = storePriceToTomanNumber(p.regular_price, currency.value);
	const sale = storePriceToTomanNumber(p.sale_price, currency.value);
	form.regularPriceToman = reg !== null && reg > 0 ? String(reg) : "";
	form.salePriceToman = sale !== null && sale > 0 ? String(sale) : "";

	form.manageStock = Boolean(p.manage_stock);
	form.stockQuantity =
		p.stock_quantity !== null && p.stock_quantity !== undefined
			? String(p.stock_quantity)
			: "0";
	form.stockStatus = normalizeStockStatus(p.stock_status);
	form.categoryIds = (p.categories || []).map((c) => c.id);
	form.mainImage = p.image || null;
	form.galleryImages = p.gallery ? [...p.gallery] : [];

	form.attributes = (p.attributes || []).map((a) => ({
		name: a.name,
		slug: a.slug,
		optionsText: a.options.join("، "),
	}));

	form.variations = (p.variations || []).map((v) => {
		const vReg = storePriceToTomanNumber(v.regular_price, currency.value);
		const vSale = storePriceToTomanNumber(v.sale_price, currency.value);
		return {
			id: v.id,
			sku: v.sku || "",
			regularPriceToman: vReg !== null && vReg > 0 ? String(vReg) : "",
			salePriceToman: vSale !== null && vSale > 0 ? String(vSale) : "",
			manageStock: Boolean(v.manage_stock),
			stockQuantity:
				v.manage_stock && v.stock_quantity !== null && v.stock_quantity !== undefined
					? String(v.stock_quantity)
					: "",
			stockStatus: normalizeStockStatus(v.stock_status),
			attributes: { ...v.attributes },
		};
	});
}

watch(
	() => props.initialProduct,
	(p) => {
		if (p) populateFromProduct(p);
	},
	{ immediate: true },
);

const filteredCategories = computed(() => {
	const q = categorySearch.value.trim().toLowerCase();
	if (!q) return props.meta.categories;
	return props.meta.categories.filter((c) =>
		c.name.toLowerCase().includes(q),
	);
});

function toggleCategory(id: number) {
	if (form.categoryIds.includes(id)) {
		form.categoryIds = form.categoryIds.filter((c) => c !== id);
	} else {
		form.categoryIds = [...form.categoryIds, id];
	}
}

async function handleSubmit(confirmVariationDelete = false) {
	if (isSaving.value) return;
	if (isUploadingMedia.value) {
		push.warning("لطفاً تا پایان آپلود تصاویر صبر کنید");
		return;
	}
	if (!form.name.trim()) {
		push.error("نام محصول الزامی است");
		return;
	}

	const trimmedSku = form.sku.trim();
	const payload: CreateProductPayload = {
		name: form.name.trim(),
		type: form.type,
		...(trimmedSku || isEdit.value ? { sku: trimmedSku } : {}),
		status: form.status,
		featured: form.featured,
		short_description: form.shortDescription,
		description: form.description,
		category_ids: form.categoryIds,
		image_id: form.mainImage?.id ?? 0,
		gallery_image_ids: form.galleryImages.map((g) => g.id),
	};

	if (form.type === "simple") {
		const rawReg = form.regularPriceToman.trim();
		const rawSale = form.salePriceToman.trim();
		const regStore = tomanInputToStorePrice(rawReg, currency.value);
		const saleStore = tomanInputToStorePrice(rawSale, currency.value);

		if (rawReg !== "" && regStore === "") {
			push.error("فرمت قیمت عادی نامعتبر است");
			return;
		}
		if (rawSale !== "" && saleStore === "") {
			push.error("فرمت قیمت فروش ویژه نامعتبر است");
			return;
		}
		if (saleStore !== "" && Number(saleStore) > 0) {
			if (!regStore || Number(regStore) <= 0 || Number(saleStore) >= Number(regStore)) {
				push.error(
					"برای ثبت قیمت فروش ویژه، قیمت عادی معتبر وارد کنید و قیمت ویژه باید کمتر از قیمت عادی باشد",
				);
				return;
			}
		}

		payload.regular_price = regStore;
		payload.sale_price = saleStore;
		payload.manage_stock = form.manageStock;
		if (form.manageStock) {
			payload.stock_quantity = form.stockQuantity === "" ? 0 : form.stockQuantity;
		} else {
			payload.stock_status = form.stockStatus;
		}
	} else {
		const normalizedAttributes = form.attributes
			.map((a) => ({
				name: a.name.trim(),
				slug: a.slug.trim(),
				options: a.optionsText
					.split(/[،,|]/)
					.map((o) => o.trim())
					.filter(Boolean),
			}))
			.filter((a) => a.name.length > 0 && a.options.length > 0);

		if (normalizedAttributes.length === 0) {
			push.error("برای محصول متغیر، حداقل یک ویژگی با مقادیر معتبر وارد کنید");
			return;
		}
		if (form.variations.length === 0) {
			push.error("لطفاً ابتدا دکمه «تولید / بروزرسانی لیست تنوع‌ها» را بزنید تا حداقل یک تنوع ساخته شود");
			return;
		}

		const normalizedVariations = [];
		for (const v of form.variations) {
			const label = Object.values(v.attributes).join(" / ") || "تنوع";
			const rawVReg = v.regularPriceToman.trim();
			const rawVSale = v.salePriceToman.trim();
			const vRegStore = tomanInputToStorePrice(rawVReg, currency.value);
			const vSaleStore = tomanInputToStorePrice(rawVSale, currency.value);

			if (!rawVReg || vRegStore === "" || Number(vRegStore) <= 0) {
				push.error(`لطفاً قیمت عادی معتبر برای تنوع «${label}» وارد کنید`);
				return;
			}
			if (rawVSale !== "" && vSaleStore === "") {
				push.error(`فرمت قیمت فروش ویژه برای تنوع «${label}» نامعتبر است`);
				return;
			}
			if (vSaleStore !== "" && Number(vSaleStore) > 0 && Number(vSaleStore) >= Number(vRegStore)) {
				push.error(`قیمت فروش ویژه تنوع «${label}» باید کمتر از قیمت عادی آن باشد`);
				return;
			}

			normalizedVariations.push({
				id: v.id,
				sku: v.sku.trim(),
				regular_price: vRegStore,
				sale_price: vSaleStore,
				manage_stock: v.manageStock,
				stock_quantity: v.manageStock ? (v.stockQuantity === "" ? 0 : v.stockQuantity) : null,
				stock_status: v.stockStatus,
				attributes: v.attributes,
			});
		}

		if (isEdit.value && props.initialProduct?.variations?.length) {
			const keptIds = new Set(
				normalizedVariations.map((v) => v.id).filter((id): id is number => Boolean(id)),
			);
			const removedCount = props.initialProduct.variations.filter(
				(orig) => orig.id && !keptIds.has(orig.id),
			).length;
			if (removedCount > 0 && !confirmVariationDelete) {
				pendingVariationDeleteCount.value = removedCount;
				return;
			}
		}

		payload.attributes = normalizedAttributes;
		payload.variations = normalizedVariations;
		payload.sync_variations = true;
	}

	pendingVariationDeleteCount.value = 0;
	isSaving.value = true;
	try {
		const res = isEdit.value
			? await adminFetch<{ product: AdminProduct }>(
					`/api/admin/products/${props.initialProduct!.id}`,
					{ method: "PATCH", body: payload },
				)
			: await adminFetch<{ product: AdminProduct }>("/api/admin/products", {
					method: "POST",
					body: payload,
				});

		push.success(isEdit.value ? "محصول با موفقیت بروزرسانی شد" : "محصول جدید با موفقیت ساخته شد");
		emit("saved", res.product);
	} catch (err) {
		notifyError(err, "خطا در ذخیره‌سازی محصول");
	} finally {
		isSaving.value = false;
	}
}

async function handleDelete() {
	if (!props.initialProduct?.id || isDeleting.value) return;
	isDeleting.value = true;
	try {
		await adminFetch(`/api/admin/products/${props.initialProduct.id}`, {
			method: "DELETE",
		});
		push.info("محصول به زباله‌دان منتقل شد");
		emit("deleted", props.initialProduct.id);
	} catch (err) {
		notifyError(err, "خطا در حذف محصول");
	} finally {
		isDeleting.value = false;
		showDeleteConfirm.value = false;
	}
}
</script>

<template>
	<form class="space-y-6" @submit.prevent="handleSubmit(false)">
		<!-- Sticky Action Header -->
		<div
			class="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-3xl p-4 shadow-sm">
			<div class="flex items-center gap-3">
				<NuxtLink
					:to="localePath('/admin/products')"
					class="w-9 h-9 rounded-xl bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 flex items-center justify-center transition">
					<UIcon name="i-iconamoon-arrow-right-2-bold" size="18" />
				</NuxtLink>
				<div>
					<h1 class="text-lg sm:text-xl font-bold">
						{{ isEdit ? "ویرایش محصول" : "افزودن محصول جدید" }}
					</h1>
					<p v-if="isRial" class="text-[11px] text-emerald-600 dark:text-emerald-400">
						قیمت‌ها را به تومان وارد کنید (تبدیل خودکار به ریال هنگام ذخیره در ووکامرس)
					</p>
				</div>
			</div>

			<div class="flex items-center gap-2">
				<button
					v-if="isEdit"
					type="button"
					@click="showDeleteConfirm = true"
					class="px-3.5 py-2 rounded-xl text-xs font-semibold text-red-600 dark:text-red-400 bg-red-500/10 hover:bg-red-500/20 transition">
					حذف کالا
				</button>
				<button
					type="submit"
					:disabled="isSaving || isUploadingMedia"
					class="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold bg-[#23a26d] dark:bg-[#40d195] text-white dark:text-black hover:brightness-110 transition disabled:opacity-50">
					<UIcon v-if="isSaving || isUploadingMedia" name="i-svg-spinners-90-ring-with-bg" size="18" />
					<UIcon v-else name="i-iconamoon-check-bold" size="18" />
					<span>{{ isUploadingMedia ? "در حال آپلود تصویر..." : isEdit ? "ذخیره تغییرات" : "انتشار محصول" }}</span>
				</button>
			</div>
		</div>

		<!-- Variation Deletion Confirmation Banner -->
		<div
			v-if="pendingVariationDeleteCount > 0"
			class="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 flex flex-wrap items-center justify-between gap-3">
			<span class="text-xs font-medium text-amber-800 dark:text-amber-200">
				با ذخیره این فرم، {{ pendingVariationDeleteCount }} تنوع قبلی به‌طور دائمی از ووکامرس حذف خواهد شد. آیا مطمئن هستید؟
			</span>
			<div class="flex items-center gap-2">
				<button
					type="button"
					:disabled="isSaving"
					@click="handleSubmit(true)"
					class="px-3.5 py-1.5 rounded-xl bg-amber-600 text-white text-xs font-semibold disabled:opacity-50">
					بله، ذخیره و حذف تنوع‌ها
				</button>
				<button
					type="button"
					:disabled="isSaving"
					@click="pendingVariationDeleteCount = 0"
					class="px-3.5 py-1.5 rounded-xl bg-neutral-200 dark:bg-neutral-800 text-xs font-medium disabled:opacity-50">
					انصراف
				</button>
			</div>
		</div>

		<!-- Delete Confirmation Banner -->
		<div
			v-if="showDeleteConfirm"
			class="p-4 rounded-2xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 flex flex-wrap items-center justify-between gap-3">
			<span class="text-xs font-medium text-red-700 dark:text-red-300">
				آیا از انتقال این محصول به زباله‌دان ووکامرس مطمئن هستید؟
			</span>
			<div class="flex items-center gap-2">
				<button
					type="button"
					:disabled="isDeleting"
					@click="handleDelete"
					class="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-red-600 text-white text-xs font-semibold disabled:opacity-50">
					<UIcon v-if="isDeleting" name="i-svg-spinners-90-ring-with-bg" size="14" />
					<span>بله، حذف شود</span>
				</button>
				<button
					type="button"
					:disabled="isDeleting"
					@click="showDeleteConfirm = false"
					class="px-3.5 py-1.5 rounded-xl bg-neutral-200 dark:bg-neutral-800 text-xs font-medium disabled:opacity-50">
					انصراف
				</button>
			</div>
		</div>

		<div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
			<!-- Main Column -->
			<div class="lg:col-span-8 space-y-6">
				<!-- Basic Details -->
				<div
					class="bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-3xl p-5 space-y-4">
					<h2 class="text-base font-bold">اطلاعات پایه</h2>

					<div>
						<label class="block text-xs font-semibold mb-1.5">
							نام محصول <span class="text-red-500">*</span>
						</label>
						<input
							v-model="form.name"
							type="text"
							required
							placeholder="مثلاً: کالسکه مسافرتی نوزاد مدل..."
							class="w-full h-11 px-3.5 rounded-2xl text-sm bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 outline-none focus:border-[#23a26d]" />
					</div>

					<div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
						<div>
							<label class="block text-xs font-semibold mb-1.5">کد کالا (SKU)</label>
							<input
								v-model="form.sku"
								type="text"
								dir="ltr"
								placeholder="اختیاری (تولید خودکار در صورت خالی بودن)"
								class="w-full h-10 px-3 rounded-xl text-sm bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 outline-none font-mono" />
						</div>
						<div>
							<label class="block text-xs font-semibold mb-1.5">نوع محصول</label>
							<select
								v-model="form.type"
								class="w-full h-10 px-3 rounded-xl text-sm bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 outline-none">
								<option value="simple">محصول ساده (تک قیمت و موجودی)</option>
								<option value="variable">محصول متغیر (دارای سایز / رنگ / مدل)</option>
							</select>
						</div>
					</div>

					<div>
						<label class="block text-xs font-semibold mb-1.5">توضیح کوتاه</label>
						<textarea
							v-model="form.shortDescription"
							rows="2"
							placeholder="خلاصه ویژگی‌های محصول..."
							class="w-full p-3 rounded-2xl text-sm bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 outline-none resize-y" />
					</div>

					<div>
						<label class="block text-xs font-semibold mb-1.5">توضیحات کامل</label>
						<textarea
							v-model="form.description"
							rows="5"
							placeholder="مشخصات کامل، جنس پارچه، ابعاد و راهنمای استفاده..."
							class="w-full p-3 rounded-2xl text-sm bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 outline-none resize-y" />
					</div>
				</div>

				<!-- Simple Pricing & Inventory -->
				<div
					v-if="form.type === 'simple'"
					class="bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-3xl p-5 space-y-4">
					<h2 class="text-base font-bold">قیمت و موجودی</h2>

					<div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
						<div>
							<label class="block text-xs font-semibold mb-1.5">قیمت عادی (تومان)</label>
							<input
								v-model="form.regularPriceToman"
								type="text"
								inputmode="numeric"
								dir="ltr"
								placeholder="مثلاً 1250000"
								class="w-full h-10 px-3 rounded-xl text-sm bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 outline-none font-mono" />
							<p v-if="form.regularPriceToman" class="text-[11px] text-neutral-500 mt-1">
								{{ formatToman(form.regularPriceToman) }} تومان
							</p>
						</div>
						<div>
							<label class="block text-xs font-semibold mb-1.5">قیمت فروش ویژه (تومان)</label>
							<input
								v-model="form.salePriceToman"
								type="text"
								inputmode="numeric"
								dir="ltr"
								placeholder="اختیاری"
								class="w-full h-10 px-3 rounded-xl text-sm bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 outline-none font-mono" />
							<p v-if="form.salePriceToman" class="text-[11px] text-emerald-600 mt-1">
								{{ formatToman(form.salePriceToman) }} تومان
							</p>
						</div>
					</div>

					<div class="pt-2 border-t border-neutral-100 dark:border-neutral-800 space-y-3">
						<label class="flex items-center gap-2 text-xs font-semibold cursor-pointer">
							<input v-model="form.manageStock" type="checkbox" class="rounded" />
							<span>مدیریت تعداد موجودی انبار</span>
						</label>

						<div v-if="form.manageStock" class="max-w-xs">
							<label class="block text-xs font-semibold mb-1">تعداد موجود در انبار</label>
							<input
								v-model="form.stockQuantity"
								type="text"
								inputmode="numeric"
								dir="ltr"
								class="w-full h-10 px-3 rounded-xl text-sm bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 outline-none font-mono" />
						</div>
						<div v-else class="max-w-xs">
							<label class="block text-xs font-semibold mb-1">وضعیت موجودی</label>
							<select
								v-model="form.stockStatus"
								class="w-full h-10 px-3 rounded-xl text-sm bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 outline-none">
								<option value="instock">موجود در انبار</option>
								<option value="outofstock">ناموجود</option>
								<option value="onbackorder">پیش‌خرید</option>
							</select>
						</div>
					</div>
				</div>

				<!-- Variable Product Editor -->
				<div
					v-else
					class="bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-3xl p-5">
					<h2 class="text-base font-bold mb-4">تنوع‌های محصول</h2>
					<AdminVariationsEditor
						v-model:attributes="form.attributes"
						v-model:variations="form.variations"
						:global-attributes="meta.attributes" />
				</div>
			</div>

			<!-- Sidebar Column -->
			<div class="lg:col-span-4 space-y-6">
				<!-- Status & Featured -->
				<div
					class="bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-3xl p-5 space-y-4">
					<h2 class="text-base font-bold">انتشار</h2>

					<div>
						<label class="block text-xs font-semibold mb-1.5">وضعیت</label>
						<select
							v-model="form.status"
							class="w-full h-10 px-3 rounded-xl text-sm bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 outline-none">
							<option value="publish">منتشر شده</option>
							<option value="draft">پیش‌نویس</option>
							<option value="pending">در انتظار بررسی</option>
							<option value="private">خصوصی</option>
						</select>
					</div>

					<label class="flex items-center gap-2 text-xs font-semibold cursor-pointer">
						<input v-model="form.featured" type="checkbox" class="rounded" />
						<span>نمایش در بخش محصولات ویژه (صفحه اصلی)</span>
					</label>
				</div>

				<!-- Images -->
				<div
					class="bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-3xl p-5">
					<h2 class="text-base font-bold mb-4">تصاویر محصول</h2>
					<AdminMediaUploader
						v-model:main-image="form.mainImage"
						v-model:gallery-images="form.galleryImages"
						v-model:uploading="isUploadingMedia" />
				</div>

				<!-- Categories -->
				<div
					class="bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-3xl p-5 space-y-3">
					<h2 class="text-base font-bold">دسته‌بندی‌ها</h2>
					<input
						v-model="categorySearch"
						type="text"
						placeholder="جستجوی دسته‌بندی..."
						class="w-full h-9 px-3 rounded-xl text-xs bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 outline-none" />
					<div class="max-h-60 overflow-y-auto space-y-1.5 pl-1">
						<label
							v-for="cat in filteredCategories"
							:key="cat.id"
							class="flex items-center gap-2 text-xs py-1 px-2 rounded-lg hover:bg-neutral-50 dark:hover:bg-neutral-800 cursor-pointer">
							<input
								type="checkbox"
								:checked="form.categoryIds.includes(cat.id)"
								@change="toggleCategory(cat.id)"
								class="rounded" />
							<span :class="{ 'pr-3 text-neutral-500': cat.parent > 0 }">
								{{ cat.parent > 0 ? "↳ " : "" }}{{ cat.name }}
							</span>
						</label>
						<p v-if="!filteredCategories.length" class="text-xs text-neutral-400 py-2">
							دسته‌بندی یافت نشد.
						</p>
					</div>
				</div>
			</div>
		</div>
	</form>
</template>
