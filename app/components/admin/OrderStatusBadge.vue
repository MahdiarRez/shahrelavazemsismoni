<script setup lang="ts">
const props = defineProps<{
	status: string;
}>();

const STATUS_MAP: Record<string, { label: string; classes: string }> = {
	processing: {
		label: "در حال آماده‌سازی",
		classes: "bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/20",
	},
	completed: {
		label: "تکمیل / تحویل شده",
		classes: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/20",
	},
	"on-hold": {
		label: "در انتظار بررسی",
		classes: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/20",
	},
	pending: {
		label: "در انتظار پرداخت",
		classes: "bg-neutral-500/15 text-neutral-700 dark:text-neutral-300 border-neutral-500/20",
	},
	cancelled: {
		label: "لغو شده",
		classes: "bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/20",
	},
	failed: {
		label: "ناموفق",
		classes: "bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/20",
	},
	refunded: {
		label: "مرجوع شده",
		classes: "bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-500/20",
	},
};

const info = computed(() => {
	const key = (props.status || "").replace(/^wc-/, "");
	return (
		STATUS_MAP[key] || {
			label: key || "نامشخص",
			classes: "bg-neutral-500/15 text-neutral-700 dark:text-neutral-300 border-neutral-500/20",
		}
	);
});
</script>

<template>
	<span
		:class="[
			'inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold border whitespace-nowrap',
			info.classes,
		]">
		{{ info.label }}
	</span>
</template>
