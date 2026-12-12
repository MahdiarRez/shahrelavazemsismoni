// server/api/search.get.ts
import { getSearchProductsQuery } from '~/gql/queries/getSearchProducts';
import { requestQuery } from '~~/server/utils/wpgraphql';

const MAX_CACHE_ENTRIES = 100;
const CACHE_TTL_MS = 60_000;
const searchCache = new Map<string, { data: unknown; expiresAt: number }>();

export default defineEventHandler(async (event) => {
  const { search = '' } = getQuery(event) as { search?: string };
  const cleanSearch = String(search || '').trim();
  const cacheKey = cleanSearch.toLowerCase();

  const now = Date.now();
  const hit = searchCache.get(cacheKey);
  if (hit && hit.expiresAt > now) {
    // Refresh insertion order for simple LRU behavior
    searchCache.delete(cacheKey);
    searchCache.set(cacheKey, hit);
    return hit.data;
  }

  const data = await requestQuery(getSearchProductsQuery, { search: cleanSearch });

  if (searchCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = searchCache.keys().next().value;
    if (oldestKey !== undefined) searchCache.delete(oldestKey);
  }
  searchCache.set(cacheKey, { data, expiresAt: now + CACHE_TTL_MS });

  return data;
});
