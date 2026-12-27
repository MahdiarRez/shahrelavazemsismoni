<script setup lang="ts">
import { push } from "notivue";
import { toEnglishDigits, toPersianDigits } from "~~/shared/helpers";
import type { AdminGlobalAttribute } from "~~/shared/types/admin";
import {
	buildAttributeNamePatch,
	buildVariationComboSignature,
	buildVariationStockQuantityPatch,
	buildVariationStockStatusPatch,
	normalizeVariationAttributeKey,
	removeVariationAttributeKey,
	renameVariationAttributeKey,
	type VariationStockStatus,
} from "~~/shared/utils/adminVariations";

export interface EditableAttribute {
	name: string;
	slug: string;
	optionsText: string;
}

export interface EditableVariation {
	id?: number;
	sku: string;
	regularPriceToman: string;
	salePriceToman: string;
	manageStock: boolean;
	stockQuantity: string;
	stockStatus: "instock" | "outofstock" | "onbackorder";
	attributes: Record<string, string>;
}

const props = defineProps<{
	attributes: EditableAttribute[];
	variations: EditableVariation[];
	globalAttributes: AdminGlobalAttribute[];
}>();

const emit = defineEmits<{
	"update:attributes": [value: EditableAttribute[]];
	"update:variations": [value: EditableVariation[]];
}>();

const selectedGlobalSlug = ref("");
const bulkPriceToman = ref("");
const bulkStockQty = ref("");

function parseOptions(text: string): string[] {
	return Array.from(
		new Set(
			text
				.split(/[،,|]/)
				.map((s) => s.trim())
				.filter(Boolean),
		),
	);
}

function addAttribute() {
	const next = [...props.attributes];
	if (selectedGlobalSlug.value) {
		const globalAttr = props.globalAttributes.find((a) => a.slug === selectedGlobalSlug.value);
		if (globalAttr) {
			if (
				next.some(
					(a) =>
						normalizeVariationAttributeKey(a.slug) ===
						normalizeVariationAttributeKey(globalAttr.slug),
				)
			) {
				push.warning("این ویژگی قبلاً اضافه شده است");
				return;
			}
			next.push({
				name: globalAttr.name,
				slug: globalAttr.slug,
				optionsText: globalAttr.options.map((o) => o.name).join("، "),
			});
			selectedGlobalSlug.value = "";
			emit("update:attributes", next);
			return;
		}
	}

	next.push({
		name: "",
		slug: "",
		optionsText: "",
	});
	emit("update:attributes", next);
}

function updateAttr(index: number, patch: Partial<EditableAttribute>) {
	const next = props.attributes.map((item, idx) =>
		idx === index ? { ...item, ...patch } : item,
	);
	emit("update:attributes", next);
}

function onAttrNameInput(index: number, nextName: string) {
	const attr = props.attributes[index];
	if (!attr) return;
	updateAttr(index, buildAttributeNamePatch(attr.slug, nextName, attr.name));

	if (!attr.slug.startsWith("pa_")) {
		const oldKey = attr.slug.trim() || attr.name.trim();
		const newKey = nextName.trim();
		const nextVariations = renameVariationAttributeKey(props.variations, oldKey, newKey);
		if (nextVariations !== props.variations) {
			emit("update:variations", nextVariations);
		}
	}
}

function removeAttr(index: number) {
	const removed = props.attributes[index];
	emit(
		"update:attributes",
		props.attributes.filter((_, idx) => idx !== index),
	);
	if (removed) {
		const removedKey = removed.slug.trim() || removed.name.trim();
		const cleanedVariations = removeVariationAttributeKey(props.variations, removedKey);
		if (cleanedVariations !== props.variations) {
			emit("update:variations", cleanedVariations);
		}
	}
}

function generateVariations() {
	const validAttrs = props.attributes
		.map((a) => ({
			name: a.name.trim(),
			key: a.slug.trim() || a.name.trim(),
			options: parseOptions(a.optionsText),
		}))
		.filter((a) => a.name && a.key && a.options.length > 0);

	if (!validAttrs.length) {
		push.error("ابتدا حداقل یک ویژگی با مقادیر معتبر وارد کنید (مثال: S، M، L)");
		return;
	}

	const seenKeys = new Set<string>();
	for (const attr of validAttrs) {
		const normalizedKey = normalizeVariationAttributeKey(attr.key);
		if (seenKeys.has(normalizedKey)) {
			push.error("نام ویژگی‌ها نباید تکراری باشد");
			return;
		}
		seenKeys.add(normalizedKey);
	}

	let combos: Array<Record<string, string>> = [{}];
	for (const attr of validAttrs) {
		const expanded: Array<Record<string, string>> = [];
		for (const combo of combos) {
			for (const opt of attr.options) {
				expanded.push({ ...combo, [attr.key]: opt });
			}
		}
		combos = expanded;
		if (combos.length > 60) {
			push.error("حداکثر ۶۰ ترکیب تنوع در هر مرحله قابل تولید است");
			return;
		}
	}

	const existingBySig = new Map<string, EditableVariation>();
	for (const v of props.variations) {
		existingBySig.set(buildVariationComboSignature(v.attributes), v);
	}

	const next: EditableVariation[] = combos.map((attrs) => {
		const sig = buildVariationComboSignature(attrs);
		const existing = existingBySig.get(sig);
		if (existing) {
			return {
				...existing,
				attributes: attrs,
			};
		}
		return {
			sku: "",
			regularPriceToman: "",
			salePriceToman: "",
			manageStock: true,
			stockQuantity: "1",
			stockStatus: "instock",
			attributes: attrs,
		};
	});

	emit("update:variations", next);
	push.success(`${toPersianDigits(next.length)} تنوع آماده ویرایش شد`);
}

function updateVariation(index: number, patch: Partial<EditableVariation>) {
	const next = props.variations.map((v, idx) =>
		idx === index ? { ...v, ...patch } : v,
	);
	emit("update:variations", next);
}

function onVariationStockStatusChange(index: number, nextStatus: VariationStockStatus) {
	const current = props.variations[index];
	if (!current) return;
	updateVariation(index, buildVariationStockStatusPatch(current, nextStatus));
}

function onVariationStockQuantityInput(index: number, event: Event) {
	const input = event.target as HTMLInputElement;
	const patch = buildVariationStockQuantityPatch(input.value);
	const sanitized = patch.stockQuantity ?? "";
	if (input.value !== sanitized) {
		input.value = sanitized;
	}
	updateVariation(index, patch);
}

function removeVariation(index: number) {
	emit(
		"update:variations",
		props.variations.filter((_, idx) => idx !== index),
	);
}

function applyBulkValues() {
	if (!props.variations.length) return;
	const cleanPrice = toEnglishDigits(bulkPriceToman.value).replace(/[^\d]/g, "");
	const cleanQty = toEnglishDigits(bulkStockQty.value).replace(/\D/g, "");
	if (!cleanPrice && !cleanQty) {
		push.warning("حداقل قیمت یا تعداد موجودی را برای اعمال گروهی وارد کنید");
		return;
	}

	const next = props.variations.map((v) => {
		const updated = { ...v };
		if (cleanPrice) {
			updated.regularPriceToman = cleanPrice;
		}
		if (cleanQty) {
			updated.manageStock = true;
			updated.stockQuantity = cleanQty;
			updated.stockStatus = Number(cleanQty) > 0 ? "instock" : "outofstock";
		}
		return updated;
	});
	emit("update:variations", next);
	push.success("مقادیر برای تمام تنوع‌ها اعمال شد");
}

function formatVariationLabel(attrs: Record<string, string>): string {
	return Object.values(attrs).join(" / ") || "تنوع";
}
</script>

<template>
	<div class="space-y-5">
		<!-- Attributes Builder -->
		<div class="space-y-3">
			<div class="flex flex-wrap items-center justify-between gap-2">
				<div>
					<h4 class="text-sm font-bold">۱. ویژگی‌های تنوع (سایز، رنگ، مدل...)</h4>
					<p class="text-xs text-neutral-500 dark:text-neutral-400">
						مقادیر هر ویژگی را با کاما (، یا ,) جدا کنید و سپس تنوع‌ها را بسازید.
					</p>
				</div>
				<div class="flex items-center gap-2">
					<select
						v-if="globalAttributes.length"
						v-model="selectedGlobalSlug"
						class="h-9 px-3 rounded-xl text-xs bg-neutral-100 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 outline-none">
						<option value="">ویژگی دلخواه جدید</option>
						<option
							v-for="ga in globalAttributes"
							:key="ga.slug"
							:value="ga.slug">
							{{ ga.name }} ({{ ga.slug }})
						</option>
					</select>
					<button
						type="button"
						@click="addAttribute"
						class="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl text-xs font-semibold bg-neutral-900 dark:bg-white text-white dark:text-black hover:opacity-90 transition">
						<UIcon name="i-iconamoon-sign-plus-bold" size="14" />
						<span>افزودن ویژگی</span>
					</button>
				</div>
			</div>

			<div v-if="attributes.length" class="space-y-2.5">
				<div
					v-for="(attr, idx) in attributes"
					:key="idx"
					class="p-3 rounded-2xl bg-neutral-50 dark:bg-neutral-800/60 border border-neutral-200/80 dark:border-neutral-700/70 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
					<div class="sm:col-span-4">
						<div class="flex items-center justify-between gap-1.5 mb-1">
							<label class="block text-[11px] text-neutral-500">نام ویژگی</label>
							<span
								v-if="attr.slug.startsWith('pa_')"
								class="px-1.5 py-0.5 rounded-md text-[10px] font-medium bg-blue-500/10 text-blue-600 dark:text-blue-400">
								ویژگی سراسری
							</span>
						</div>
						<input
							:value="attr.name"
							:disabled="attr.slug.startsWith('pa_')"
							@input="onAttrNameInput(idx, ($event.target as HTMLInputElement).value)"
							type="text"
							placeholder="مثلاً: سایز یا رنگ"
							class="w-full h-9 px-3 rounded-xl text-xs bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 outline-none disabled:opacity-60 disabled:cursor-not-allowed" />
					</div>
					<div class="sm:col-span-7">
						<label class="block text-[11px] text-neutral-500 mb-1">مقادیر (با ، جدا کنید)</label>
						<input
							:value="attr.optionsText"
							@input="updateAttr(idx, { optionsText: ($event.target as HTMLInputElement).value })"
							type="text"
							placeholder="مثلاً: آبی، صورتی، طوسی"
							class="w-full h-9 px-3 rounded-xl text-xs bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 outline-none" />
					</div>
					<div class="sm:col-span-1 flex justify-end sm:pt-4">
						<button
							type="button"
							@click="removeAttr(idx)"
							class="p-2 text-red-500 hover:bg-red-500/10 rounded-xl transition"
							title="حذف ویژگی">
							<UIcon name="i-iconamoon-trash-light" size="16" />
						</button>
					</div>
				</div>
			</div>

			<div class="flex justify-end">
				<button
					type="button"
					@click="generateVariations"
					class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-[#23a26d] dark:bg-[#40d195] text-white dark:text-black hover:brightness-110 transition">
					<UIcon name="i-iconamoon-restart" size="15" />
					<span>تولید / بروزرسانی لیست تنوع‌ها</span>
				</button>
			</div>
		</div>

		<!-- Bulk Actions & Variations List -->
		<div v-if="variations.length" class="space-y-3 pt-4 border-t border-neutral-200/70 dark:border-neutral-800">
			<div class="flex flex-wrap items-end justify-between gap-3">
				<h4 class="text-sm font-bold">
					۲. تنوع‌ها ({{ toPersianDigits(variations.length) }} مورد)
				</h4>
				<div class="flex flex-wrap items-center gap-2 bg-neutral-100 dark:bg-neutral-800/80 p-2 rounded-2xl">
					<input
						v-model="bulkPriceToman"
						type="text"
						inputmode="numeric"
						dir="ltr"
						placeholder="قیمت گروهی (تومان)"
						class="h-8 w-36 px-2.5 rounded-xl text-xs bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 outline-none font-mono" />
					<input
						v-model="bulkStockQty"
						type="text"
						inputmode="numeric"
						dir="ltr"
						placeholder="تعداد موجودی"
						class="h-8 w-24 px-2.5 rounded-xl text-xs bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 outline-none font-mono" />
					<button
						type="button"
						@click="applyBulkValues"
						class="h-8 px-3 rounded-xl text-xs font-semibold bg-neutral-900 dark:bg-white text-white dark:text-black">
						اعمال به همه
					</button>
				</div>
			</div>

			<div class="space-y-2.5">
				<div
					v-for="(v, idx) in variations"
					:key="v.id ?? `${formatVariationLabel(v.attributes)}-${idx}`"
					class="p-3.5 rounded-2xl bg-neutral-50 dark:bg-neutral-800/60 border border-neutral-200/80 dark:border-neutral-700/70 space-y-3">
					<div class="flex items-center justify-between gap-2">
						<span class="px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-xs font-bold">
							{{ formatVariationLabel(v.attributes) }}
						</span>
						<button
							type="button"
							@click="removeVariation(idx)"
							class="text-xs text-red-500 hover:bg-red-500/10 px-2 py-1 rounded-lg transition">
							حذف تنوع
						</button>
					</div>

					<div class="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
						<div>
							<label class="block text-[11px] text-neutral-500 mb-1">قیمت عادی (تومان) *</label>
							<input
								:value="v.regularPriceToman"
								@input="updateVariation(idx, { regularPriceToman: ($event.target as HTMLInputElement).value })"
								type="text"
								inputmode="numeric"
								dir="ltr"
								placeholder="مثلاً 350000"
								class="w-full h-9 px-2.5 rounded-xl text-xs bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 outline-none font-mono" />
						</div>
						<div>
							<label class="block text-[11px] text-neutral-500 mb-1">فروش ویژه (تومان)</label>
							<input
								:value="v.salePriceToman"
								@input="updateVariation(idx, { salePriceToman: ($event.target as HTMLInputElement).value })"
								type="text"
								inputmode="numeric"
								dir="ltr"
								placeholder="اختیاری"
								class="w-full h-9 px-2.5 rounded-xl text-xs bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 outline-none font-mono" />
						</div>
						<div>
							<label class="block text-[11px] text-neutral-500 mb-1">کد SKU تنوع</label>
							<input
								:value="v.sku"
								@input="updateVariation(idx, { sku: ($event.target as HTMLInputElement).value })"
								type="text"
								dir="ltr"
								placeholder="اختیاری"
								class="w-full h-9 px-2.5 rounded-xl text-xs bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 outline-none font-mono" />
						</div>
						<div>
							<label class="block text-[11px] text-neutral-500 mb-1">وضعیت موجودی</label>
							<select
								:value="v.stockStatus"
								@change="onVariationStockStatusChange(idx, ($event.target as HTMLSelectElement).value as VariationStockStatus)"
								class="w-full h-9 px-2.5 rounded-xl text-xs bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 outline-none">
								<option value="instock">موجود</option>
								<option value="outofstock">ناموجود</option>
								<option value="onbackorder">پیش‌خرید</option>
							</select>
						</div>
						<div>
							<label class="block text-[11px] text-neutral-500 mb-1">تعداد انبار</label>
							<input
								:value="v.stockQuantity"
								@input="onVariationStockQuantityInput(idx, $event)"
								type="text"
								inputmode="numeric"
								dir="ltr"
								placeholder="تعداد"
								class="w-full h-9 px-2.5 rounded-xl text-xs bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 outline-none font-mono" />
						</div>
					</div>
				</div>
			</div>
		</div>
	</div>
</template>
