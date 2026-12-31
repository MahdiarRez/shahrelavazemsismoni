<script setup lang="ts">
import { formatAdminNumber } from "~~/shared/utils/adminCurrency";
import {
	parseDescriptionToList,
	serializeDescriptionList,
} from "~~/shared/utils/adminDescription";

interface DescriptionEntry {
	id: number;
	text: string;
}

const props = defineProps<{
	modelValue: string;
	id?: string;
}>();

const emit = defineEmits<{
	"update:modelValue": [value: string];
}>();

let nextEntryId = 1;
function createEntry(text = ""): DescriptionEntry {
	return { id: nextEntryId++, text };
}

const mode = ref<"list" | "html">("list");
const entries = ref<DescriptionEntry[]>([createEntry("")]);
const hasLegacyHtmlWarning = ref(false);
const showPreview = ref(false);
const lastEmitted = ref<string | null>(null);
const liveAnnouncement = ref("");

const itemInputRefs = new Map<number, HTMLInputElement>();
const rowRefs = new Map<number, HTMLElement>();

function setItemInputRef(el: Element | ComponentPublicInstance | null, id: number) {
	if (typeof HTMLInputElement !== "undefined" && el instanceof HTMLInputElement) {
		itemInputRefs.set(id, el);
	} else {
		itemInputRefs.delete(id);
	}
}

function setRowRef(el: Element | ComponentPublicInstance | null, id: number) {
	if (typeof HTMLElement !== "undefined" && el instanceof HTMLElement) {
		rowRefs.set(id, el);
	} else {
		rowRefs.delete(id);
	}
}

const filledItems = computed(() =>
	entries.value.map((entry) => entry.text.trim()).filter(Boolean),
);

function syncFromExternalValue(val: string) {
	const parsed = parseDescriptionToList(val);
	entries.value = parsed.items.length
		? parsed.items.map((text) => createEntry(text))
		: [createEntry("")];
	if (parsed.isLossless) {
		mode.value = "list";
		hasLegacyHtmlWarning.value = false;
	} else {
		mode.value = "html";
		hasLegacyHtmlWarning.value = true;
	}
}

watch(
	() => props.modelValue,
	(val) => {
		if (val === lastEmitted.value) return;
		syncFromExternalValue(val || "");
	},
	{ immediate: true },
);

function emitListHtml() {
	const html = serializeDescriptionList(entries.value.map((e) => e.text));
	lastEmitted.value = html;
	emit("update:modelValue", html);
}

function updateItem(idx: number, nextValue: string) {
	const entry = entries.value[idx];
	if (!entry) return;
	entry.text = nextValue;
	emitListHtml();
}

async function addItem(afterIndex?: number) {
	const insertAt =
		afterIndex !== undefined ? afterIndex + 1 : entries.value.length;
	const created = createEntry("");
	entries.value.splice(insertAt, 0, created);
	await nextTick();
	itemInputRefs.get(created.id)?.focus();
}

async function removeItem(idx: number) {
	if (entries.value.length <= 1) {
		const first = entries.value[0];
		if (first) {
			first.text = "";
			emitListHtml();
			await nextTick();
			itemInputRefs.get(first.id)?.focus();
		}
		return;
	}
	entries.value.splice(idx, 1);
	emitListHtml();
	await nextTick();
	const focusTarget = entries.value[Math.max(0, idx - 1)];
	if (focusTarget) {
		itemInputRefs.get(focusTarget.id)?.focus();
	}
}

function moveEntryByIndex(fromIndex: number, toIndex: number) {
	if (
		fromIndex === toIndex ||
		fromIndex < 0 ||
		toIndex < 0 ||
		fromIndex >= entries.value.length ||
		toIndex >= entries.value.length
	) {
		return;
	}
	const [moved] = entries.value.splice(fromIndex, 1);
	if (!moved) return;
	entries.value.splice(toIndex, 0, moved);
	emitListHtml();
	liveAnnouncement.value = `ردیف به جایگاه ${formatAdminNumber(toIndex + 1)} منتقل شد`;
}

// --- Touch & Pointer Drag-to-Sort ---
const draggingId = ref<number | null>(null);
const dragOffsetY = ref(0);
let dragPointerId: number | null = null;
let dragStartY = 0;

function onHandlePointerDown(id: number, event: PointerEvent) {
	if (entries.value.length <= 1) return;
	if (event.pointerType === "mouse" && event.button !== 0) return;

	event.preventDefault();
	draggingId.value = id;
	dragPointerId = event.pointerId;
	dragStartY = event.clientY;
	dragOffsetY.value = 0;

	if (typeof window !== "undefined") {
		window.addEventListener("pointermove", onWindowPointerMove, { passive: false });
		window.addEventListener("pointerup", onWindowPointerUp);
		window.addEventListener("pointercancel", onWindowPointerUp);
	}
}

function onWindowPointerMove(event: PointerEvent) {
	if (draggingId.value === null || event.pointerId !== dragPointerId) return;
	event.preventDefault();

	let offsetY = event.clientY - dragStartY;
	let currentIndex = entries.value.findIndex((e) => e.id === draggingId.value);
	if (currentIndex === -1) return;

	// Swap upward while pointer crosses previous row midpoint
	while (currentIndex > 0 && offsetY < 0) {
		const prevEntry = entries.value[currentIndex - 1];
		const prevEl = prevEntry ? rowRefs.get(prevEntry.id) : null;
		const prevHeight = prevEl ? prevEl.getBoundingClientRect().height : 48;
		if (offsetY < -(prevHeight / 2)) {
			moveEntryByIndex(currentIndex, currentIndex - 1);
			dragStartY -= prevHeight;
			offsetY += prevHeight;
			currentIndex--;
			if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
				navigator.vibrate(8);
			}
		} else {
			break;
		}
	}

	// Swap downward while pointer crosses next row midpoint
	while (currentIndex < entries.value.length - 1 && offsetY > 0) {
		const nextEntry = entries.value[currentIndex + 1];
		const nextEl = nextEntry ? rowRefs.get(nextEntry.id) : null;
		const nextHeight = nextEl ? nextEl.getBoundingClientRect().height : 48;
		if (offsetY > nextHeight / 2) {
			moveEntryByIndex(currentIndex, currentIndex + 1);
			dragStartY += nextHeight;
			offsetY -= nextHeight;
			currentIndex++;
			if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
				navigator.vibrate(8);
			}
		} else {
			break;
		}
	}

	dragOffsetY.value = offsetY;
}

function stopDragging() {
	draggingId.value = null;
	dragOffsetY.value = 0;
	dragPointerId = null;
	if (typeof window !== "undefined") {
		window.removeEventListener("pointermove", onWindowPointerMove);
		window.removeEventListener("pointerup", onWindowPointerUp);
		window.removeEventListener("pointercancel", onWindowPointerUp);
	}
}

function onWindowPointerUp(event: PointerEvent) {
	if (dragPointerId !== null && event.pointerId !== dragPointerId) return;
	stopDragging();
}

onBeforeUnmount(() => {
	stopDragging();
});

function onHandleKeydown(idx: number, event: KeyboardEvent) {
	if (event.key === "ArrowUp" && idx > 0) {
		event.preventDefault();
		moveEntryByIndex(idx, idx - 1);
	} else if (event.key === "ArrowDown" && idx < entries.value.length - 1) {
		event.preventDefault();
		moveEntryByIndex(idx, idx + 1);
	}
}

function onItemKeydown(idx: number, event: KeyboardEvent) {
	if (event.key === "Enter") {
		event.preventDefault();
		void addItem(idx);
	} else if (
		event.key === "Backspace" &&
		(entries.value[idx]?.text || "") === "" &&
		entries.value.length > 1
	) {
		event.preventDefault();
		void removeItem(idx);
	}
}

async function onItemPaste(idx: number, event: ClipboardEvent) {
	const text = event.clipboardData?.getData("text/plain") || "";
	if (!/[\r\n]/.test(text)) return;

	const lines = text
		.split(/\r?\n/)
		.map((line) => line.replace(/^\s*(?:[-*•·▪▸–—]+)\s+/, "").trim())
		.filter(Boolean);
	if (lines.length <= 1) return;

	event.preventDefault();
	const newEntries = lines.map((line) => createEntry(line));
	const current = (entries.value[idx]?.text || "").trim();
	if (!current) {
		entries.value.splice(idx, 1, ...newEntries);
	} else {
		entries.value.splice(idx + 1, 0, ...newEntries);
	}
	emitListHtml();
	await nextTick();
	const lastCreated = newEntries[newEntries.length - 1];
	if (lastCreated) {
		itemInputRefs.get(lastCreated.id)?.focus();
	}
}

function switchToListMode() {
	const parsed = parseDescriptionToList(props.modelValue || "");
	entries.value = parsed.items.length
		? parsed.items.map((text) => createEntry(text))
		: [createEntry("")];
	hasLegacyHtmlWarning.value = false;
	mode.value = "list";
	emitListHtml();
}

function switchToHtmlMode() {
	mode.value = "html";
}

function onHtmlInput(event: Event) {
	const val = (event.target as HTMLTextAreaElement).value;
	lastEmitted.value = val;
	emit("update:modelValue", val);
}
</script>

<template>
	<div class="space-y-2.5 min-w-0">
		<!-- Screen-reader live region for reorder announcements -->
		<div class="sr-only" aria-live="polite">
			{{ liveAnnouncement }}
		</div>

		<!-- Header: Label + Count + Mode Switcher -->
		<div class="flex items-center justify-between gap-2 flex-wrap">
			<div class="flex items-center gap-2 min-w-0">
				<label
					:for="id"
					class="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
					توضیحات کامل
				</label>
				<span
					v-if="mode === 'list' && filledItems.length"
					class="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/10 text-[#1b8356] dark:text-[#40d195] tabular-nums">
					{{ formatAdminNumber(filledItems.length) }} مورد
				</span>
			</div>

			<div
				class="inline-flex items-center p-0.5 rounded-xl bg-neutral-100 dark:bg-neutral-800 border border-neutral-200/70 dark:border-neutral-700/70 shrink-0"
				role="tablist"
				aria-label="حالت ویرایش توضیحات کامل">
				<button
					type="button"
					role="tab"
					:aria-selected="mode === 'list'"
					@click="switchToListMode"
					:class="[
						'inline-flex items-center gap-1.5 min-h-[34px] sm:min-h-[30px] px-2.5 py-1 rounded-lg text-xs font-semibold transition',
						mode === 'list'
							? 'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 shadow-sm'
							: 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-800 dark:hover:text-neutral-200',
					]">
					<UIcon name="i-iconamoon-menu-burger-horizontal-bold" size="13" aria-hidden="true" />
					<span>لیست ویژگی‌ها</span>
				</button>
				<button
					type="button"
					role="tab"
					:aria-selected="mode === 'html'"
					@click="switchToHtmlMode"
					:class="[
						'inline-flex items-center gap-1.5 min-h-[34px] sm:min-h-[30px] px-2.5 py-1 rounded-lg text-xs font-semibold transition',
						mode === 'html'
							? 'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 shadow-sm'
							: 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-800 dark:hover:text-neutral-200',
					]">
					<UIcon name="i-iconamoon-code-bold" size="13" aria-hidden="true" />
					<span>کد HTML</span>
				</button>
			</div>
		</div>

		<!-- Mode 1: Touch-Sortable Bullet-List Builder -->
		<div v-if="mode === 'list'" class="space-y-2.5">
			<div
				class="rounded-2xl border border-neutral-200/80 dark:border-neutral-800 bg-neutral-50/70 dark:bg-neutral-800/35 overflow-hidden">
				<!-- Sortable Rows -->
				<div class="divide-y divide-neutral-200/60 dark:divide-neutral-800/80">
					<div
						v-for="(entry, idx) in entries"
						:key="entry.id"
						:ref="(el) => setRowRef(el, entry.id)"
						:style="
							draggingId === entry.id
								? { transform: `translate3d(0, ${dragOffsetY}px, 0)` }
								: undefined
						"
						:class="[
							'flex items-center gap-1 sm:gap-1.5 px-1.5 sm:px-2 py-1.5 min-w-0 transition-shadow',
							draggingId === entry.id
								? 'relative z-10 bg-white dark:bg-neutral-900 rounded-xl shadow-md ring-2 ring-[#23a26d]/40 dark:ring-[#40d195]/40'
								: 'bg-transparent hover:bg-white/60 dark:hover:bg-neutral-900/40',
						]">
						<!-- Tactile Drag Handle (finger & mouse sortable, keyboard arrow supported) -->
						<button
							type="button"
							:disabled="entries.length <= 1"
							:aria-label="`جابه‌جایی ردیف ${idx + 1}. برای مرتب‌سازی بکشید یا از کلیدهای جهت بالا و پایین استفاده کنید.`"
							title="برای تغییر ترتیب بکشید"
							:class="[
								'min-h-[44px] min-w-[36px] sm:min-h-[38px] sm:min-w-[34px] rounded-xl flex items-center justify-center shrink-0 touch-none [-webkit-user-select:none] select-none transition',
								entries.length <= 1
									? 'text-neutral-300 dark:text-neutral-700 cursor-default'
									: draggingId === entry.id
										? 'text-[#23a26d] dark:text-[#40d195] cursor-grabbing bg-emerald-500/10'
										: 'text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-300 cursor-grab active:cursor-grabbing',
							]"
							@pointerdown="onHandlePointerDown(entry.id, $event)"
							@keydown="onHandleKeydown(idx, $event)">
							<svg
								class="w-4 h-4 shrink-0"
								viewBox="0 0 16 16"
								fill="currentColor"
								aria-hidden="true">
								<circle cx="5.5" cy="3.5" r="1.25" />
								<circle cx="10.5" cy="3.5" r="1.25" />
								<circle cx="5.5" cy="8" r="1.25" />
								<circle cx="10.5" cy="8" r="1.25" />
								<circle cx="5.5" cy="12.5" r="1.25" />
								<circle cx="10.5" cy="12.5" r="1.25" />
							</svg>
						</button>

						<!-- Subtle Storefront Accent Dot/Bar -->
						<span
							class="w-0.5 h-5 rounded-full bg-[#23a26d]/60 dark:bg-[#40d195]/60 shrink-0"
							aria-hidden="true" />

						<!-- Bullet Text Input -->
						<input
							:id="idx === 0 ? id : undefined"
							:ref="(el) => setItemInputRef(el, entry.id)"
							:value="entry.text"
							type="text"
							placeholder="مثلاً: جنس پارچه کتان ضد حساسیت، مناسب بدو تولد..."
							:aria-label="`ویژگی شماره ${idx + 1}`"
							class="flex-1 min-w-0 min-h-[44px] h-11 sm:h-10 px-2.5 rounded-xl text-base sm:text-sm bg-transparent border border-transparent text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 outline-none focus:bg-white dark:focus:bg-neutral-900 focus:border-[#23a26d] dark:focus:border-[#40d195] focus:ring-2 focus:ring-[#23a26d]/15 transition"
							@input="updateItem(idx, ($event.target as HTMLInputElement).value)"
							@keydown="onItemKeydown(idx, $event)"
							@paste="onItemPaste(idx, $event)" />

						<!-- Inline Remove Icon -->
						<button
							type="button"
							aria-label="حذف این مورد"
							title="حذف"
							@click="removeItem(idx)"
							class="inline-flex items-center justify-center min-h-[44px] min-w-[40px] sm:min-h-[36px] sm:min-w-[36px] rounded-xl text-neutral-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-500/10 active:bg-red-500/15 transition shrink-0">
							<UIcon name="i-iconamoon-close-bold" size="15" aria-hidden="true" />
						</button>
					</div>
				</div>

				<!-- Integrated Footer Actions -->
				<div class="border-t border-neutral-200/70 dark:border-neutral-800 bg-white/80 dark:bg-neutral-900/60 px-2.5 py-2 flex items-center justify-between gap-2">
					<button
						type="button"
						@click="addItem()"
						class="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-semibold text-[#1b8356] dark:text-[#40d195] hover:bg-[#23a26d]/10 active:scale-[0.99] transition">
						<UIcon name="i-iconamoon-sign-plus-bold" size="15" aria-hidden="true" />
						<span>افزودن ویژگی جدید</span>
					</button>

					<button
						v-if="filledItems.length"
						type="button"
						:aria-expanded="showPreview"
						@click="showPreview = !showPreview"
						class="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-medium text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition">
						<UIcon name="i-iconamoon-eye" size="15" aria-hidden="true" />
						<span>{{ showPreview ? "بستن پیش‌نمایش" : "پیش‌نمایش" }}</span>
					</button>
				</div>
			</div>

			<p class="text-[11px] text-neutral-500 dark:text-neutral-400 leading-relaxed px-0.5">
				برای مرتب‌سازی دستگیره را با انگشت بکشید • با Enter ردیف جدید بسازید یا چند خط را یکجا Paste کنید.
			</p>

			<!-- Live Storefront Preview -->
			<div
				v-if="showPreview && filledItems.length"
				class="p-3.5 rounded-2xl bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 shadow-sm space-y-2">
				<div class="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400">
					پیش‌نمایش در صفحه محصول:
				</div>
				<ul class="space-y-1.5 text-xs sm:text-sm text-neutral-800 dark:text-neutral-200 leading-7">
					<li
						v-for="(line, i) in filledItems"
						:key="i"
						class="pr-3.5 border-r-2 border-[#e9124b]/60">
						{{ line }}
					</li>
				</ul>
			</div>
		</div>

		<!-- Mode 2: Raw HTML Escape Hatch -->
		<div v-else class="space-y-2.5">
			<div
				v-if="hasLegacyHtmlWarning"
				class="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-amber-800 dark:text-amber-300">
				<span class="leading-relaxed">
					این توضیحات شامل تگ‌های HTML سفارشی است. برای حفظ فرمت فعلی در حالت HTML باز شد.
				</span>
				<button
					type="button"
					@click="switchToListMode"
					class="inline-flex items-center justify-center min-h-[40px] sm:min-h-[34px] px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold transition shrink-0 self-start sm:self-auto">
					تبدیل به لیست ویژگی‌ها
				</button>
			</div>

			<textarea
				:id="id"
				:value="modelValue"
				rows="6"
				dir="rtl"
				placeholder="<ul>&#10;<li>ویژگی اول...</li>&#10;<li>ویژگی دوم...</li>&#10;</ul>"
				class="w-full min-h-[144px] p-3.5 rounded-2xl text-base sm:text-sm font-mono bg-neutral-50 dark:bg-neutral-800/80 border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 outline-none focus:bg-white dark:focus:bg-neutral-900 focus:border-[#23a26d] dark:focus:border-[#40d195] focus:ring-2 focus:ring-[#23a26d]/15 resize-y transition"
				@input="onHtmlInput" />
		</div>
	</div>
</template>
