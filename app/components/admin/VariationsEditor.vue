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
	<div class="space-y-6 min-w-0">
		<!-- Step 1: Attributes Builder -->
		<div class="space-y-3.5 min-w-0">
			<div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
				<div class="min-w-0">
					<h3 class="text-sm font-bold text-neutral-900 dark:text-neutral-100">
						۱. ویژگی‌های تنوع (سایز، رنگ، مدل...)
					</h3>
					<p class="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5 leading-relaxed">
						مقادیر هر ویژگی را با کاما (، یا ,) جدا کنید و سپس تنوع‌ها را بسازید.
					</p>
				</div>

				<div class="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto shrink-0">
					<select
						v-if="globalAttributes.length"
						v-model="selectedGlobalSlug"
						aria-label="انتخاب ویژگی سراسری"
						class="w-full sm:w-52 min-h-[44px] h-11 sm:h-10 px-3.5 rounded-xl text-base sm:text-sm bg-neutral-50 dark:bg-neutral-800/80 border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 outline-none focus:bg-white dark:focus:bg-neutral-900 focus:border-[#23a26d] dark:focus:border-[#40d195] focus:ring-2 focus:ring-[#23a26d]/15 transition">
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
						class="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[40px] px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-950 hover:opacity-90 active:scale-[0.99] transition shrink-0">
						<UIcon name="i-iconamoon-sign-plus-bold" size="16" aria-hidden="true" />
						<span>افزودن ویژگی</span>
					</button>
				</div>
			</div>

			<!-- Attribute Rows (stacked cleanly on mobile) -->
			<div v-if="attributes.length" class="space-y-3">
				<div
					v-for="(attr, idx) in attributes"
					:key="idx"
					class="p-3.5 sm:p-4 rounded-2xl bg-neutral-50 dark:bg-neutral-800/60 border border-neutral-200/80 dark:border-neutral-700/70 space-y-3 min-w-0">
					<div class="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
						<div class="sm:col-span-4 space-y-1.5 min-w-0">
							<div class="flex items-center justify-between gap-2">
								<label class="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
									نام ویژگی
								</label>
								<span
									v-if="attr.slug.startsWith('pa_')"
									class="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-blue-500/10 text-blue-700 dark:text-blue-300 border border-blue-500/20 whitespace-nowrap">
									ویژگی سراسری
								</span>
							</div>
							<input
								:value="attr.name"
								:disabled="attr.slug.startsWith('pa_')"
								@input="onAttrNameInput(idx, ($event.target as HTMLInputElement).value)"
								type="text"
								placeholder="مثلاً: سایز یا رنگ"
								class="w-full min-h-[44px] h-11 sm:h-10 px-3.5 rounded-xl text-base sm:text-sm bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 outline-none focus:border-[#23a26d] dark:focus:border-[#40d195] focus:ring-2 focus:ring-[#23a26d]/15 disabled:opacity-60 disabled:cursor-not-allowed transition" />
						</div>

						<div class="sm:col-span-7 space-y-1.5 min-w-0">
							<label class="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
								مقادیر (با ، جدا کنید)
							</label>
							<input
								:value="attr.optionsText"
								@input="updateAttr(idx, { optionsText: ($event.target as HTMLInputElement).value })"
								type="text"
								placeholder="مثلاً: آبی، صورتی، طوسی"
								class="w-full min-h-[44px] h-11 sm:h-10 px-3.5 rounded-xl text-base sm:text-sm bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 outline-none focus:border-[#23a26d] dark:focus:border-[#40d195] focus:ring-2 focus:ring-[#23a26d]/15 transition" />
						</div>

						<div class="sm:col-span-1 flex justify-end">
							<button
								type="button"
								@click="removeAttr(idx)"
								aria-label="حذف ویژگی"
								title="حذف ویژگی"
								class="inline-flex items-center justify-center gap-1.5 w-full sm:w-10 min-h-[44px] sm:min-h-[40px] px-3 sm:px-0 rounded-xl text-xs font-semibold text-red-600 dark:text-red-400 bg-red-500/10 hover:bg-red-500/15 transition">
								<UIcon name="i-iconamoon-trash-light" size="16" aria-hidden="true" />
								<span class="sm:hidden">حذف این ویژگی</span>
							</button>
						</div>
					</div>
				</div>
			</div>

			<!-- Prominent Generate CTA (visually separated from destructive icons) -->
			<div class="pt-3 border-t border-neutral-100 dark:border-neutral-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
				<p class="text-xs text-neutral-500 dark:text-neutral-400">
					پس از تکمیل ویژگی‌ها، لیست تنوع‌ها را تولید یا همگام‌سازی کنید.
				</p>
				<button
					type="button"
					@click="generateVariations"
					class="inline-flex items-center justify-center gap-2 w-full sm:w-auto min-h-[44px] sm:min-h-[40px] px-5 py-2 rounded-xl text-sm font-semibold bg-[#23a26d] dark:bg-[#40d195] text-white dark:text-neutral-950 hover:brightness-105 active:scale-[0.99] transition shrink-0 shadow-sm">
					<UIcon name="i-iconamoon-restart" size="17" aria-hidden="true" />
					<span>تولید / بروزرسانی لیست تنوع‌ها</span>
				</button>
			</div>
		</div>

		<!-- Step 2: Bulk Actions & Variations Cards -->
		<div v-if="variations.length" class="space-y-4 pt-5 border-t border-neutral-200/80 dark:border-neutral-800 min-w-0">
			<div class="flex items-center justify-between gap-2">
				<h3 class="text-sm font-bold text-neutral-900 dark:text-neutral-100 tabular-nums">
					۲. لیست تنوع‌ها ({{ toPersianDigits(variations.length) }} مورد)
				</h3>
			</div>

			<!-- Bulk Fill Toolbar -->
			<div class="p-3.5 rounded-2xl bg-neutral-50 dark:bg-neutral-800/60 border border-neutral-200/80 dark:border-neutral-700/70 space-y-2.5 sm:space-y-0 sm:grid sm:grid-cols-12 sm:gap-2.5 sm:items-center">
				<div class="grid grid-cols-1 sm:grid-cols-2 sm:col-span-9 gap-2.5 min-w-0">
					<input
						v-model="bulkPriceToman"
						type="text"
						inputmode="numeric"
						dir="ltr"
						placeholder="قیمت گروهی (تومان)"
						aria-label="قیمت گروهی به تومان"
						class="w-full min-h-[44px] h-11 sm:h-10 px-3.5 rounded-xl text-base sm:text-sm font-mono tabular-nums bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 outline-none focus:border-[#23a26d] dark:focus:border-[#40d195] focus:ring-2 focus:ring-[#23a26d]/15 transition" />
					<input
						v-model="bulkStockQty"
						type="text"
						inputmode="numeric"
						dir="ltr"
						placeholder="تعداد موجودی گروهی"
						aria-label="تعداد موجودی گروهی"
						class="w-full min-h-[44px] h-11 sm:h-10 px-3.5 rounded-xl text-base sm:text-sm font-mono tabular-nums bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 outline-none focus:border-[#23a26d] dark:focus:border-[#40d195] focus:ring-2 focus:ring-[#23a26d]/15 transition" />
				</div>
				<button
					type="button"
					@click="applyBulkValues"
					class="w-full sm:col-span-3 inline-flex items-center justify-center min-h-[44px] sm:min-h-[40px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-950 hover:opacity-90 active:scale-[0.99] transition">
					اعمال به همه
				</button>
			</div>

			<!-- Structured Scannable Variation Cards -->
			<div class="space-y-3">
				<article
					v-for="(v, idx) in variations"
					:key="v.id ?? `${formatVariationLabel(v.attributes)}-${idx}`"
					class="p-4 rounded-2xl bg-neutral-50/80 dark:bg-neutral-800/50 border border-neutral-200/80 dark:border-neutral-700/70 space-y-3.5 min-w-0">
					<!-- Card Header: Attribute Pill + Delete -->
					<div class="flex items-center justify-between gap-2 pb-2.5 border-b border-neutral-200/70 dark:border-neutral-700/70 min-w-0">
						<div class="flex flex-wrap items-center gap-1.5 min-w-0">
							<span class="inline-flex items-center px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20 text-xs font-bold break-words">
								{{ formatVariationLabel(v.attributes) }}
							</span>
						</div>

						<button
							type="button"
							@click="removeVariation(idx)"
							class="inline-flex items-center justify-center gap-1 min-h-[44px] sm:min-h-[36px] px-3 rounded-xl text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-500/10 transition shrink-0">
							<UIcon name="i-iconamoon-trash-light" size="15" aria-hidden="true" />
							<span>حذف</span>
						</button>
					</div>

					<!-- Responsive 2-Col / 3-Col Field Grid (never crushed) -->
					<div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
						<div class="space-y-1.5 min-w-0">
							<label class="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
								قیمت عادی (تومان) <span class="text-red-500">*</span>
							</label>
							<input
								:value="v.regularPriceToman"
								@input="updateVariation(idx, { regularPriceToman: ($event.target as HTMLInputElement).value })"
								type="text"
								inputmode="numeric"
								dir="ltr"
								placeholder="مثلاً 350000"
								class="w-full min-h-[44px] h-11 sm:h-10 px-3.5 rounded-xl text-base sm:text-sm font-mono tabular-nums bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 outline-none focus:border-[#23a26d] dark:focus:border-[#40d195] focus:ring-2 focus:ring-[#23a26d]/15 transition" />
						</div>

						<div class="space-y-1.5 min-w-0">
							<label class="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
								فروش ویژه (تومان)
							</label>
							<input
								:value="v.salePriceToman"
								@input="updateVariation(idx, { salePriceToman: ($event.target as HTMLInputElement).value })"
								type="text"
								inputmode="numeric"
								dir="ltr"
								placeholder="اختیاری"
								class="w-full min-h-[44px] h-11 sm:h-10 px-3.5 rounded-xl text-base sm:text-sm font-mono tabular-nums bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 outline-none focus:border-[#23a26d] dark:focus:border-[#40d195] focus:ring-2 focus:ring-[#23a26d]/15 transition" />
						</div>

						<div class="space-y-1.5 min-w-0">
							<label class="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
								کد SKU تنوع
							</label>
							<input
								:value="v.sku"
								@input="updateVariation(idx, { sku: ($event.target as HTMLInputElement).value })"
								type="text"
								dir="ltr"
								placeholder="اختیاری"
								class="w-full min-h-[44px] h-11 sm:h-10 px-3.5 rounded-xl text-base sm:text-sm font-mono tabular-nums bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 outline-none focus:border-[#23a26d] dark:focus:border-[#40d195] focus:ring-2 focus:ring-[#23a26d]/15 transition" />
						</div>

						<div class="space-y-1.5 min-w-0">
							<label class="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
								وضعیت موجودی
							</label>
							<select
								:value="v.stockStatus"
								@change="onVariationStockStatusChange(idx, ($event.target as HTMLSelectElement).value as VariationStockStatus)"
								class="w-full min-h-[44px] h-11 sm:h-10 px-3.5 rounded-xl text-base sm:text-sm bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 outline-none focus:border-[#23a26d] dark:focus:border-[#40d195] focus:ring-2 focus:ring-[#23a26d]/15 transition">
								<option value="instock">موجود</option>
								<option value="outofstock">ناموجود</option>
								<option value="onbackorder">پیش‌خرید</option>
							</select>
						</div>

						<div class="space-y-1.5 min-w-0">
							<label class="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
								تعداد انبار
							</label>
							<input
								:value="v.stockQuantity"
								@input="onVariationStockQuantityInput(idx, $event)"
								type="text"
								inputmode="numeric"
								dir="ltr"
								placeholder="تعداد"
								class="w-full min-h-[44px] h-11 sm:h-10 px-3.5 rounded-xl text-base sm:text-sm font-mono tabular-nums bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 outline-none focus:border-[#23a26d] dark:focus:border-[#40d195] focus:ring-2 focus:ring-[#23a26d]/15 transition" />
						</div>
					</div>
				</article>
			</div>
		</div>
	</div>
</template>
