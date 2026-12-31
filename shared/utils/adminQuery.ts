export function parseQueryPage(raw: unknown): number {
	const value = Array.isArray(raw) ? raw[0] : raw;
	if (value === null || value === undefined || value === "") return 1;
	const num = Number(value);
	return Number.isSafeInteger(num) && num >= 1 ? num : 1;
}

export function parseQueryString(raw: unknown, fallback = ""): string {
	const value = Array.isArray(raw) ? raw[0] : raw;
	if (value === null || value === undefined) return fallback;
	const str = String(value);
	return str === "" ? fallback : str;
}

export function buildAdminListQuery<T extends Record<string, string>>(
	values: T,
	defaults: T,
	page: number,
): Record<string, string> {
	const query: Record<string, string> = {};
	for (const key of Object.keys(defaults) as Array<keyof T>) {
		const val = values[key];
		if (val && val !== defaults[key]) {
			query[key as string] = val;
		}
	}
	if (page > 1) {
		query.page = String(page);
	}
	return query;
}
