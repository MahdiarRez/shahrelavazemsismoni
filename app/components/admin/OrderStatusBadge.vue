<script setup lang="ts">
import { getOrderStatusInfo } from "~~/shared/utils/adminOrderStatus";

const props = defineProps<{
	status: string;
}>();

const normalizedStatus = computed(() => (props.status || "").replace(/^wc-/, ""));
const info = computed(() => getOrderStatusInfo(props.status));

const DOT_COLOR_MAP: Record<string, string> = {
	processing: "bg-blue-500 dark:bg-blue-400",
	completed: "bg-emerald-500 dark:bg-emerald-400",
	"on-hold": "bg-amber-500 dark:bg-amber-400",
	pending: "bg-neutral-500 dark:bg-neutral-400",
	cancelled: "bg-red-500 dark:bg-red-400",
	refunded: "bg-purple-500 dark:bg-purple-400",
	failed: "bg-red-500 dark:bg-red-400",
};

const dotClass = computed(
	() => DOT_COLOR_MAP[normalizedStatus.value] || "bg-neutral-500 dark:bg-neutral-400",
);
</script>

<template>
	<span
		:class="[
			'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] sm:text-xs font-semibold border ring-1 ring-inset ring-black/[0.04] dark:ring-white/[0.06] whitespace-nowrap shrink-0 leading-none',
			info.classes,
		]">
		<span :class="['w-1.5 h-1.5 rounded-full shrink-0', dotClass]" aria-hidden="true" />
		<span>{{ info.label }}</span>
	</span>
</template>
