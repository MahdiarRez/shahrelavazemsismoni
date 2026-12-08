// app/composables/useCategories.ts
export const useCategories = async () => {
	const { data, pending, error, refresh } = await useAsyncData(
		"categories",
		() => $fetch<any>("/api/categories"),
		{
			getCachedData: (key, nuxtApp) =>
				nuxtApp.payload.data[key] ?? nuxtApp.static.data[key],
		},
	);

	const categories = computed(() =>
		(data.value?.productCategories?.nodes || []).filter(
			(c: any) => c.products?.nodes?.length,
		),
	);

	return {
		data,
		pending,
		error,
		refresh,
		categories,
	};
};
