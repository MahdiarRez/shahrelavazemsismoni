<script setup lang="ts">
import { formatNumericInput, parseNumericInputDigits } from "~~/shared/utils/adminCurrency";

const props = withDefaults(
	defineProps<{
		modelValue: string;
		id?: string;
		placeholder?: string;
		disabled?: boolean;
		ariaLabel?: string;
		surface?: "neutral" | "white";
	}>(),
	{
		id: undefined,
		placeholder: undefined,
		disabled: false,
		ariaLabel: undefined,
		surface: "neutral",
	},
);

const emit = defineEmits<{
	"update:modelValue": [value: string];
	"raw-input": [rawValue: string];
}>();

const displayValue = computed(() => formatNumericInput(props.modelValue));

const surfaceClass = computed(() =>
	props.surface === "white"
		? "bg-white dark:bg-neutral-900"
		: "bg-neutral-50 dark:bg-neutral-800/80 focus:bg-white dark:focus:bg-neutral-900",
);

function countDigits(str: string): number {
	const matches = str.match(/[0-9۰-۹٠-٩]/g);
	return matches ? matches.length : 0;
}

function findCaretIndexForDigitCount(formatted: string, digitCount: number): number {
	if (digitCount <= 0) return 0;
	let seen = 0;
	for (let i = 0; i < formatted.length; i++) {
		if (/[0-9]/.test(formatted[i] || "")) {
			seen++;
			if (seen === digitCount) {
				return i + 1;
			}
		}
	}
	return formatted.length;
}

function onInput(event: Event) {
	const input = event.target as HTMLInputElement;
	const raw = input.value;
	const caret = input.selectionStart ?? raw.length;
	const digitsBeforeCaret = countDigits(raw.slice(0, caret));

	const cleanDigits = parseNumericInputDigits(raw);
	const formatted = formatNumericInput(cleanDigits);

	if (input.value !== formatted) {
		input.value = formatted;
	}

	const nextCaret = findCaretIndexForDigitCount(formatted, digitsBeforeCaret);
	if (typeof input.setSelectionRange === "function") {
		try {
			input.setSelectionRange(nextCaret, nextCaret);
		} catch {
			// Ignore selection errors on unsupported input environments
		}
	}

	emit("raw-input", raw);
	emit("update:modelValue", cleanDigits);
}
</script>

<template>
	<input
		:id="id"
		:value="displayValue"
		type="text"
		inputmode="numeric"
		autocomplete="off"
		dir="ltr"
		:placeholder="placeholder"
		:disabled="disabled"
		:aria-label="ariaLabel"
		:class="[
			'w-full min-h-[44px] h-11 sm:h-10 px-3.5 rounded-xl text-base sm:text-sm font-mono tabular-nums border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 outline-none focus:border-[#23a26d] dark:focus:border-[#40d195] focus:ring-2 focus:ring-[#23a26d]/15 transition disabled:opacity-60',
			surfaceClass,
		]"
		@input="onInput" />
</template>
