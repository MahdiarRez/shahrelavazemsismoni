<script setup lang="ts">
import { getOrderStatusInfo } from "~~/shared/utils/adminOrderStatus";

const props = defineProps<{
	status: string;
}>();

const info = computed(() => getOrderStatusInfo(props.status));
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
