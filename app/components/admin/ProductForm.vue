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
	<form class="space-y-4 sm:space-y-6 pb-24 md:pb-0" @submit.prevent="handleSubmit(false)">
		<!-- Currency Hint & Desktop Action Bar -->
		<div
			:class="[
				'bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-2xl p-3.5 sm:px-5 sm:py-3.5 shadow-sm items-center justify-between gap-3',
				isRial ? 'flex flex-col md:flex-row' : 'hidden md:flex',
			]">
			<div class="flex items-center gap-2 min-w-0 text-xs text-neutral-600 dark:text-neutral-300">
				<span
					v-if="isRial"
					class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-emerald-500/10 text-[#1b8356] dark:text-[#40d195] font-medium leading-relaxed">
					<UIcon name="i-iconamoon-shield-yes-duotone" size="16" class="shrink-0" aria-hidden="true" />
					<span>قیمت‌ها را به تومان وارد کنید (تبدیل خودکار به ریال هنگام ذخیره در ووکامرس)</span>
				</span>
				<span v-else class="text-neutral-500 dark:text-neutral-400">
					تغییرات پس از ذخیره بلافاصله در فروشگاه اعمال می‌شوند.
				</span>
			</div>

			<!-- Desktop Actions (>= md) -->
			<div class="hidden md:flex items-center gap-2 shrink-0">
				<NuxtLink
					:to="localePath('/admin/products')"
					class="inline-flex items-center justify-center min-h-[40px] px-4 py-2 rounded-xl text-xs sm:text-sm font-medium bg-white dark:bg-neutral-900 text-neutral-700 dark:text-neutral-200 border border-neutral-200/80 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-800 transition">
					انصراف
				</NuxtLink>
				<button
					type="submit"
					:disabled="isSaving || isUploadingMedia"
					class="inline-flex items-center justify-center gap-2 min-h-[40px] px-5 py-2 rounded-xl text-sm font-semibold bg-[#23a26d] dark:bg-[#40d195] text-white dark:text-neutral-950 hover:brightness-105 active:scale-[0.99] transition disabled:opacity-50">
					<UIcon
						v-if="isSaving || isUploadingMedia"
						name="i-svg-spinners-90-ring-with-bg"
						size="17"
						aria-hidden="true" />
					<UIcon v-else name="i-iconamoon-check-bold" size="17" aria-hidden="true" />
					<span>{{ isUploadingMedia ? "در حال آپلود تصویر..." : isEdit ? "ذخیره تغییرات" : "انتشار محصول" }}</span>
				</button>
			</div>
		</div>

		<!-- Desktop Variation Deletion Confirmation Banner (>= md) -->
		<div
			v-if="pendingVariationDeleteCount > 0"
			role="alert"
			class="hidden md:flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl bg-amber-500/10 border border-amber-500/25">
			<div class="flex items-center gap-2.5 min-w-0 text-xs sm:text-sm font-medium text-amber-800 dark:text-amber-200 leading-relaxed">
				<UIcon name="i-iconamoon-attention-circle-duotone" size="20" class="shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
				<span>
					با ذخیره این فرم، {{ pendingVariationDeleteCount }} تنوع قبلی به‌طور دائمی از ووکامرس حذف خواهد شد. آیا مطمئن هستید؟
				</span>
			</div>
			<div class="flex items-center gap-2 shrink-0">
				<button
					type="button"
					:disabled="isSaving"
					@click="handleSubmit(true)"
					class="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold transition disabled:opacity-50">
					<UIcon v-if="isSaving" name="i-svg-spinners-90-ring-with-bg" size="14" aria-hidden="true" />
					<span>بله، ذخیره و حذف تنوع‌ها</span>
				</button>
				<button
					type="button"
					:disabled="isSaving"
					@click="pendingVariationDeleteCount = 0"
					class="min-h-[40px] px-4 py-2 rounded-xl bg-neutral-200/80 dark:bg-neutral-800 text-neutral-800 dark:text-neutral-200 text-xs font-semibold transition disabled:opacity-50">
					انصراف
				</button>
			</div>
		</div>

		<!-- Two-Column Form Body -->
		<div class="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6 items-start">
			<!-- Main Column -->
			<div class="lg:col-span-8 space-y-4 sm:space-y-6 min-w-0">
				<!-- Section 1: Basic Information -->
				<section
					class="bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-2xl p-4 sm:p-5 shadow-sm space-y-4 min-w-0">
					<h2 class="text-sm sm:text-base font-bold text-neutral-900 dark:text-neutral-100">
						اطلاعات پایه
					</h2>

					<div class="space-y-1.5">
						<label
							for="product-name-input"
							class="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
							نام محصول <span class="text-red-500">*</span>
						</label>
						<input
							id="product-name-input"
							v-model="form.name"
							type="text"
							required
							placeholder="مثلاً: کالسکه مسافرتی نوزاد مدل..."
							class="w-full min-h-[44px] h-11 sm:h-10 px-3.5 rounded-xl text-base sm:text-sm bg-neutral-50 dark:bg-neutral-800/80 border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 outline-none focus:bg-white dark:focus:bg-neutral-900 focus:border-[#23a26d] dark:focus:border-[#40d195] focus:ring-2 focus:ring-[#23a26d]/15 transition" />
					</div>

					<div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
						<div class="space-y-1.5 min-w-0">
							<label
								for="product-sku-input"
								class="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
								کد کالا (SKU)
							</label>
							<input
								id="product-sku-input"
								v-model="form.sku"
								type="text"
								dir="ltr"
								placeholder="اختیاری (تولید خودکار در صورت خالی بودن)"
								class="w-full min-h-[44px] h-11 sm:h-10 px-3.5 rounded-xl text-base sm:text-sm font-mono tabular-nums bg-neutral-50 dark:bg-neutral-800/80 border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 outline-none focus:bg-white dark:focus:bg-neutral-900 focus:border-[#23a26d] dark:focus:border-[#40d195] focus:ring-2 focus:ring-[#23a26d]/15 transition" />
						</div>

						<div class="space-y-1.5 min-w-0">
							<label
								for="product-type-select"
								class="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
								نوع محصول
							</label>
							<select
								id="product-type-select"
								v-model="form.type"
								class="w-full min-h-[44px] h-11 sm:h-10 px-3.5 rounded-xl text-base sm:text-sm bg-neutral-50 dark:bg-neutral-800/80 border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 outline-none focus:bg-white dark:focus:bg-neutral-900 focus:border-[#23a26d] dark:focus:border-[#40d195] focus:ring-2 focus:ring-[#23a26d]/15 transition">
								<option value="simple">محصول ساده (تک قیمت و موجودی)</option>
								<option value="variable">محصول متغیر (دارای سایز / رنگ / مدل)</option>
							</select>
						</div>
					</div>

					<div class="space-y-1.5">
						<label
							for="product-short-desc"
							class="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
							توضیح کوتاه
						</label>
						<textarea
							id="product-short-desc"
							v-model="form.shortDescription"
							rows="2"
							placeholder="خلاصه ویژگی‌های محصول..."
							class="w-full min-h-[84px] p-3.5 rounded-xl text-base sm:text-sm bg-neutral-50 dark:bg-neutral-800/80 border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 outline-none focus:bg-white dark:focus:bg-neutral-900 focus:border-[#23a26d] dark:focus:border-[#40d195] focus:ring-2 focus:ring-[#23a26d]/15 resize-y transition" />
					</div>

					<div class="space-y-1.5">
						<label
							for="product-full-desc"
							class="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
							توضیحات کامل
						</label>
						<textarea
							id="product-full-desc"
							v-model="form.description"
							rows="5"
							placeholder="مشخصات کامل، جنس پارچه، ابعاد و راهنمای استفاده..."
							class="w-full min-h-[132px] p-3.5 rounded-xl text-base sm:text-sm bg-neutral-50 dark:bg-neutral-800/80 border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 outline-none focus:bg-white dark:focus:bg-neutral-900 focus:border-[#23a26d] dark:focus:border-[#40d195] focus:ring-2 focus:ring-[#23a26d]/15 resize-y transition" />
					</div>
				</section>

				<!-- Section 2A: Simple Pricing & Inventory -->
				<section
					v-if="form.type === 'simple'"
					class="bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-2xl p-4 sm:p-5 shadow-sm space-y-4 min-w-0">
					<h2 class="text-sm sm:text-base font-bold text-neutral-900 dark:text-neutral-100">
						قیمت و موجودی
					</h2>

					<div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
						<div class="space-y-1.5 min-w-0">
							<label
								for="product-regular-price"
								class="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
								قیمت عادی (تومان)
							</label>
							<input
								id="product-regular-price"
								v-model="form.regularPriceToman"
								type="text"
								inputmode="numeric"
								dir="ltr"
								placeholder="مثلاً 1250000"
								class="w-full min-h-[44px] h-11 sm:h-10 px-3.5 rounded-xl text-base sm:text-sm font-mono tabular-nums bg-neutral-50 dark:bg-neutral-800/80 border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 outline-none focus:bg-white dark:focus:bg-neutral-900 focus:border-[#23a26d] dark:focus:border-[#40d195] focus:ring-2 focus:ring-[#23a26d]/15 transition" />
							<p v-if="form.regularPriceToman" class="text-xs text-neutral-500 dark:text-neutral-400 tabular-nums">
								<span dir="ltr" class="inline-block tabular-nums">{{ formatToman(form.regularPriceToman) }}</span>
								<span class="mr-1">تومان</span>
							</p>
						</div>

						<div class="space-y-1.5 min-w-0">
							<label
								for="product-sale-price"
								class="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
								قیمت فروش ویژه (تومان)
							</label>
							<input
								id="product-sale-price"
								v-model="form.salePriceToman"
								type="text"
								inputmode="numeric"
								dir="ltr"
								placeholder="اختیاری"
								class="w-full min-h-[44px] h-11 sm:h-10 px-3.5 rounded-xl text-base sm:text-sm font-mono tabular-nums bg-neutral-50 dark:bg-neutral-800/80 border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 outline-none focus:bg-white dark:focus:bg-neutral-900 focus:border-[#23a26d] dark:focus:border-[#40d195] focus:ring-2 focus:ring-[#23a26d]/15 transition" />
							<p v-if="form.salePriceToman" class="text-xs text-emerald-600 dark:text-emerald-400 tabular-nums">
								<span dir="ltr" class="inline-block tabular-nums">{{ formatToman(form.salePriceToman) }}</span>
								<span class="mr-1">تومان</span>
							</p>
						</div>
					</div>

					<div class="pt-3 border-t border-neutral-100 dark:border-neutral-800 space-y-3">
						<label class="flex items-center gap-2.5 min-h-[44px] sm:min-h-[36px] text-xs sm:text-sm font-semibold text-neutral-800 dark:text-neutral-200 cursor-pointer select-none">
							<input v-model="form.manageStock" type="checkbox" class="w-4 h-4 rounded shrink-0 accent-[#23a26d]" />
							<span>مدیریت تعداد موجودی انبار</span>
						</label>

						<div v-if="form.manageStock" class="sm:max-w-xs space-y-1.5">
							<label
								for="product-stock-qty"
								class="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
								تعداد موجود در انبار
							</label>
							<input
								id="product-stock-qty"
								v-model="form.stockQuantity"
								type="text"
								inputmode="numeric"
								dir="ltr"
								class="w-full min-h-[44px] h-11 sm:h-10 px-3.5 rounded-xl text-base sm:text-sm font-mono tabular-nums bg-neutral-50 dark:bg-neutral-800/80 border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 outline-none focus:bg-white dark:focus:bg-neutral-900 focus:border-[#23a26d] dark:focus:border-[#40d195] focus:ring-2 focus:ring-[#23a26d]/15 transition" />
						</div>
						<div v-else class="sm:max-w-xs space-y-1.5">
							<label
								for="product-stock-status"
								class="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
								وضعیت موجودی
							</label>
							<select
								id="product-stock-status"
								v-model="form.stockStatus"
								class="w-full min-h-[44px] h-11 sm:h-10 px-3.5 rounded-xl text-base sm:text-sm bg-neutral-50 dark:bg-neutral-800/80 border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 outline-none focus:bg-white dark:focus:bg-neutral-900 focus:border-[#23a26d] dark:focus:border-[#40d195] focus:ring-2 focus:ring-[#23a26d]/15 transition">
								<option value="instock">موجود در انبار</option>
								<option value="outofstock">ناموجود</option>
								<option value="onbackorder">پیش‌خرید</option>
							</select>
						</div>
					</div>
				</section>

				<!-- Section 2B: Variable Product Editor -->
				<section
					v-else
					class="bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-2xl p-4 sm:p-5 shadow-sm min-w-0">
					<h2 class="text-sm sm:text-base font-bold text-neutral-900 dark:text-neutral-100 mb-4">
						تنوع‌های محصول
					</h2>
					<AdminVariationsEditor
						v-model:attributes="form.attributes"
						v-model:variations="form.variations"
						:global-attributes="meta.attributes" />
				</section>
			</div>

			<!-- Sidebar Column -->
			<div class="lg:col-span-4 space-y-4 sm:space-y-6 min-w-0">
				<!-- Section 3: Images -->
				<section
					class="bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-2xl p-4 sm:p-5 shadow-sm min-w-0">
					<h2 class="text-sm sm:text-base font-bold text-neutral-900 dark:text-neutral-100 mb-4">
						تصاویر محصول
					</h2>
					<AdminMediaUploader
						v-model:main-image="form.mainImage"
						v-model:gallery-images="form.galleryImages"
						v-model:uploading="isUploadingMedia" />
				</section>

				<!-- Section 4: Categories -->
				<section
					class="bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-2xl p-4 sm:p-5 shadow-sm space-y-3 min-w-0">
					<div class="flex items-center justify-between gap-2">
						<h2 class="text-sm sm:text-base font-bold text-neutral-900 dark:text-neutral-100">
							دسته‌بندی‌ها
						</h2>
						<span
							v-if="form.categoryIds.length"
							class="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/10 text-[#1b8356] dark:text-[#40d195] tabular-nums">
							{{ form.categoryIds.length }} انتخاب
						</span>
					</div>

					<input
						v-model="categorySearch"
						type="search"
						placeholder="جستجوی دسته‌بندی..."
						aria-label="جستجوی دسته‌بندی"
						class="w-full min-h-[44px] h-11 sm:h-10 px-3.5 rounded-xl text-base sm:text-sm bg-neutral-50 dark:bg-neutral-800/80 border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 outline-none focus:bg-white dark:focus:bg-neutral-900 focus:border-[#23a26d] dark:focus:border-[#40d195] focus:ring-2 focus:ring-[#23a26d]/15 transition" />

					<div class="max-h-64 overflow-y-auto space-y-1 pl-1">
						<label
							v-for="cat in filteredCategories"
							:key="cat.id"
							class="flex items-center gap-2.5 min-h-[44px] sm:min-h-[36px] text-xs sm:text-sm py-1.5 px-2.5 rounded-xl hover:bg-neutral-50 dark:hover:bg-neutral-800/70 cursor-pointer select-none transition">
							<input
								type="checkbox"
								:checked="form.categoryIds.includes(cat.id)"
								@change="toggleCategory(cat.id)"
								class="w-4 h-4 rounded shrink-0 accent-[#23a26d]" />
							<span :class="['min-w-0 break-words', cat.parent > 0 ? 'pr-3 text-neutral-500 dark:text-neutral-400' : 'text-neutral-800 dark:text-neutral-200']">
								{{ cat.parent > 0 ? "↳ " : "" }}{{ cat.name }}
							</span>
						</label>
						<p v-if="!filteredCategories.length" class="text-xs text-neutral-400 py-3 text-center">
							دسته‌بندی یافت نشد.
						</p>
					</div>
				</section>

				<!-- Section 5: Publishing -->
				<section
					class="bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-2xl p-4 sm:p-5 shadow-sm space-y-4 min-w-0">
					<h2 class="text-sm sm:text-base font-bold text-neutral-900 dark:text-neutral-100">
						انتشار
					</h2>

					<div class="space-y-1.5">
						<label
							for="product-status-select"
							class="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
							وضعیت
						</label>
						<select
							id="product-status-select"
							v-model="form.status"
							class="w-full min-h-[44px] h-11 sm:h-10 px-3.5 rounded-xl text-base sm:text-sm bg-neutral-50 dark:bg-neutral-800/80 border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 outline-none focus:bg-white dark:focus:bg-neutral-900 focus:border-[#23a26d] dark:focus:border-[#40d195] focus:ring-2 focus:ring-[#23a26d]/15 transition">
							<option value="publish">منتشر شده</option>
							<option value="draft">پیش‌نویس</option>
							<option value="pending">در انتظار بررسی</option>
							<option value="private">خصوصی</option>
						</select>
					</div>

					<label class="flex items-center gap-2.5 min-h-[44px] sm:min-h-[36px] text-xs sm:text-sm font-semibold text-neutral-800 dark:text-neutral-200 cursor-pointer select-none">
						<input v-model="form.featured" type="checkbox" class="w-4 h-4 rounded shrink-0 accent-[#23a26d]" />
						<span>نمایش در بخش محصولات ویژه (صفحه اصلی)</span>
					</label>
				</section>

				<!-- Section 6: Danger Zone (Isolated Delete Confirmation) -->
				<section
					v-if="isEdit"
					class="bg-white dark:bg-neutral-900 border border-red-500/25 rounded-2xl p-4 sm:p-5 shadow-sm space-y-3 min-w-0">
					<div class="space-y-1">
						<h2 class="text-sm sm:text-base font-bold text-red-600 dark:text-red-400">
							منطقه خطر — حذف محصول
						</h2>
						<p class="text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed">
							با حذف محصول، کالا به زباله‌دان ووکامرس منتقل می‌شود و از فروشگاه پنهان خواهد شد.
						</p>
					</div>

					<div
						v-if="showDeleteConfirm"
						role="alert"
						class="p-3.5 rounded-xl bg-red-500/10 border border-red-500/25 space-y-3">
						<p class="text-xs font-semibold text-red-700 dark:text-red-300 leading-5">
							آیا از انتقال این محصول به زباله‌دان ووکامرس مطمئن هستید؟
						</p>
						<div class="flex items-center gap-2">
							<button
								type="button"
								:disabled="isDeleting"
								@click="handleDelete"
								class="flex-1 inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[38px] px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold transition disabled:opacity-50">
								<UIcon v-if="isDeleting" name="i-svg-spinners-90-ring-with-bg" size="15" aria-hidden="true" />
								<span>بله، حذف شود</span>
							</button>
							<button
								type="button"
								:disabled="isDeleting"
								@click="showDeleteConfirm = false"
								class="min-h-[44px] sm:min-h-[38px] px-4 py-2 rounded-xl bg-neutral-200/80 dark:bg-neutral-800 text-neutral-800 dark:text-neutral-200 text-xs font-semibold transition disabled:opacity-50">
								انصراف
							</button>
						</div>
					</div>

					<button
						v-else
						type="button"
						@click="showDeleteConfirm = true"
						class="w-full inline-flex items-center justify-center gap-2 min-h-[44px] sm:min-h-[40px] px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold text-red-600 dark:text-red-400 bg-red-500/10 hover:bg-red-500/15 transition">
						<UIcon name="i-iconamoon-trash-light" size="17" aria-hidden="true" />
						<span>انتقال محصول به زباله‌دان</span>
					</button>
				</section>
			</div>
		</div>

		<!-- Mobile Sticky Save/Cancel Action Bar (md:hidden, z-20 above Bottom Tab Bar at z-30) -->
		<div
			class="md:hidden fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-20 bg-white/95 dark:bg-neutral-900/95 backdrop-blur-md border-t border-neutral-200/80 dark:border-neutral-800 shadow-[0_-4px_16px_rgba(0,0,0,0.06)] dark:shadow-[0_-4px_16px_rgba(0,0,0,0.35)] px-4 py-2.5 space-y-2.5">
			<!-- Mobile Variation Deletion Confirmation Banner -->
			<div
				v-if="pendingVariationDeleteCount > 0"
				role="alert"
				class="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-2.5">
				<p class="text-xs font-semibold text-amber-800 dark:text-amber-200 leading-5">
					با ذخیره این فرم، {{ pendingVariationDeleteCount }} تنوع قبلی به‌طور دائمی از ووکامرس حذف خواهد شد. ادامه می‌دهید؟
				</p>
				<div class="flex items-center gap-2">
					<button
						type="button"
						:disabled="isSaving"
						@click="handleSubmit(true)"
						class="flex-1 inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold transition disabled:opacity-50">
						<UIcon v-if="isSaving" name="i-svg-spinners-90-ring-with-bg" size="14" aria-hidden="true" />
						<span>بله، ذخیره و حذف تنوع‌ها</span>
					</button>
					<button
						type="button"
						:disabled="isSaving"
						@click="pendingVariationDeleteCount = 0"
						class="min-h-[44px] px-3.5 py-2 rounded-xl bg-neutral-200/80 dark:bg-neutral-800 text-neutral-800 dark:text-neutral-200 text-xs font-semibold transition disabled:opacity-50">
						انصراف
					</button>
				</div>
			</div>

			<div class="flex items-center gap-2.5">
				<NuxtLink
					:to="localePath('/admin/products')"
					class="inline-flex items-center justify-center min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold bg-neutral-100 hover:bg-neutral-200/80 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-800 dark:text-neutral-200 transition shrink-0">
					انصراف
				</NuxtLink>
				<button
					type="submit"
					:disabled="isSaving || isUploadingMedia"
					class="flex-1 inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-xl text-sm font-semibold bg-[#23a26d] dark:bg-[#40d195] text-white dark:text-neutral-950 hover:brightness-105 active:scale-[0.99] transition disabled:opacity-50">
					<UIcon
						v-if="isSaving || isUploadingMedia"
						name="i-svg-spinners-90-ring-with-bg"
						size="17"
						aria-hidden="true" />
					<UIcon v-else name="i-iconamoon-check-bold" size="17" aria-hidden="true" />
					<span>{{ isUploadingMedia ? "در حال آپلود تصویر..." : isEdit ? "ذخیره تغییرات" : "انتشار محصول" }}</span>
				</button>
			</div>
		</div>
	</form>
</template>
