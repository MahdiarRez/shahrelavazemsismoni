import type { Ref } from "vue";
import {
	buildAdminListQuery,
	parseQueryPage,
	parseQueryString,
} from "~~/shared/utils/adminQuery";

export interface UseAdminQueryFiltersOptions<T extends Record<string, string>> {
	defaults: T;
	debouncedKeys?: Array<keyof T>;
	debounceMs?: number;
}

export function useAdminQueryFilters<T extends Record<string, string>>(
	options: UseAdminQueryFiltersOptions<T>,
) {
	const route = useRoute();
	const router = useRouter();
	const initialPath = route.path;
	const debounceMs = options.debounceMs ?? 350;
	const debouncedSet = new Set<keyof T>(options.debouncedKeys ?? []);

	const filters = {} as { [K in keyof T]: Ref<string> };
	for (const key of Object.keys(options.defaults) as Array<keyof T>) {
		filters[key] = ref(parseQueryString(route.query[key as string], options.defaults[key]));
	}
	const page = ref(parseQueryPage(route.query.page));

	let isUnmounted = false;
	let isSyncingFromRoute = false;
	let debounceTimer: ReturnType<typeof setTimeout> | null = null;
	let onReloadCallback: (() => void) | null = null;

	function bindReload(cb: () => void) {
		onReloadCallback = cb;
	}

	function cancelPendingDebounce() {
		if (debounceTimer !== null) {
			clearTimeout(debounceTimer);
			debounceTimer = null;
		}
	}

	function getCurrentValues(): T {
		const result = {} as T;
		for (const key of Object.keys(options.defaults) as Array<keyof T>) {
			result[key] = filters[key].value as T[keyof T];
		}
		return result;
	}

	function syncQueryToUrl(targetPage = page.value) {
		if (isUnmounted || route.path !== initialPath) return;
		const nextQuery = buildAdminListQuery(getCurrentValues(), options.defaults, targetPage);
		router.replace({ query: nextQuery });
	}

	function triggerFilterReload() {
		if (isUnmounted || route.path !== initialPath) return;
		syncQueryToUrl(1);
		if (page.value !== 1) {
			page.value = 1;
		} else {
			onReloadCallback?.();
		}
	}

	function setPage(nextPage: number) {
		if (isUnmounted || route.path !== initialPath) return;
		const safePage = Math.max(1, Math.floor(nextPage));
		if (safePage === page.value) return;
		cancelPendingDebounce();
		page.value = safePage;
		syncQueryToUrl(safePage);
	}

	onBeforeUnmount(() => {
		isUnmounted = true;
		cancelPendingDebounce();
	});

	for (const key of Object.keys(options.defaults) as Array<keyof T>) {
		watch(
			filters[key],
			() => {
				if (isSyncingFromRoute || isUnmounted || route.path !== initialPath) return;
				if (debouncedSet.has(key)) {
					cancelPendingDebounce();
					debounceTimer = setTimeout(() => {
						debounceTimer = null;
						triggerFilterReload();
					}, debounceMs);
				} else {
					cancelPendingDebounce();
					triggerFilterReload();
				}
			},
			{ flush: "sync" },
		);
	}

	watch(
		() => route.query,
		(q) => {
			if (isUnmounted || route.path !== initialPath) return;
			let filterChanged = false;
			isSyncingFromRoute = true;
			try {
				for (const key of Object.keys(options.defaults) as Array<keyof T>) {
					const nextVal = parseQueryString(q[key as string], options.defaults[key]);
					if (nextVal !== filters[key].value) {
						if (debouncedSet.has(key)) {
							cancelPendingDebounce();
						}
						filters[key].value = nextVal;
						filterChanged = true;
					}
				}
				const nextPage = parseQueryPage(q.page);
				if (nextPage !== page.value) {
					page.value = nextPage;
					return;
				}
			} finally {
				isSyncingFromRoute = false;
			}
			if (filterChanged) {
				onReloadCallback?.();
			}
		},
	);

	return {
		filters,
		page,
		setPage,
		bindReload,
		syncQueryToUrl,
		cancelPendingDebounce,
	};
}
