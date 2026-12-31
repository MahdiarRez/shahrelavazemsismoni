// server/api/product.get.ts
import { getProductBySlugQuery, getProductQuery } from '~/gql/queries/getProduct';
import { requestQuery } from '~~/server/utils/wpgraphql';

export default cachedEventHandler(
  async event => {
    const { slug, sku } = getQuery(event) as { slug?: string; sku?: string };
    const cleanSku = sku && sku !== 'null' && sku !== 'undefined' ? String(sku).trim() : undefined;
    const cleanSlug = slug && slug !== 'null' && slug !== 'undefined' ? String(slug).trim() : undefined;

    if (!cleanSku && !cleanSlug) {
      return { product: null };
    }

    if (cleanSku) {
      const skuRes = await requestQuery<{ product?: unknown | null }>(getProductQuery, {
        sku: cleanSku,
      });
      if (skuRes?.product) {
        return skuRes;
      }
    }

    const fallbackSlug = cleanSlug || cleanSku;
    if (fallbackSlug) {
      return await requestQuery(getProductBySlugQuery, { slug: fallbackSlug });
    }

    return { product: null };
  },
  {
    maxAge: 60 * 5,
    swr: true,
    getKey: event => event.req.url!,
  }
);
