const CATALOG_CACHE_PREFIXES = [
	"nitro:handlers:_:products",
	"nitro:handlers:_:product",
	"nitro:handlers:_:categories",
	"nitro:handlers:_:search",
];

/**
 * Checks whether a Nitro cache key belongs to a cached catalog route.
 */
export function isCatalogCacheKey(key: string): boolean {
	return CATALOG_CACHE_PREFIXES.some((prefix) => key.startsWith(prefix)) ||
		key.includes("/api/products") ||
		key.includes("/api/product") ||
		key.includes("/api/categories") ||
		key.includes("/api/search");
}

/**
 * Purges storefront SWR catalog caches immediately after an admin product mutation.
 */
export async function invalidateCatalogCache(): Promise<number> {
	try {
		const storage = useStorage("cache");
		const keys = await storage.getKeys();
		const targets = keys.filter(isCatalogCacheKey);
		await Promise.all(targets.map((k) => storage.removeItem(k)));
		return targets.length;
	} catch (err) {
		console.warn("[cacheInvalidation] Failed to purge catalog cache:", err);
		return 0;
	}
}
