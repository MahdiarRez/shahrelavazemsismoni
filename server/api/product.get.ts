// server/api/product.get.ts
import { getProductQuery } from '~/gql/queries/getProduct';
import { requestQuery } from '~~/server/utils/wpgraphql';

function normalizeSku(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed === 'null' || trimmed === 'undefined') return undefined;
  return trimmed;
}

export default cachedEventHandler(
  async event => {
    const { slug, sku } = getQuery(event) as { slug?: string; sku?: string };
    const cleanSku = normalizeSku(sku);

    if (!cleanSku) {
      return { product: null };
    }

    return await requestQuery(getProductQuery, { slug, sku: cleanSku });
  },
  {
    maxAge: 60 * 5,
    swr: true,
    getKey: event => {
      const { sku } = getQuery(event) as { sku?: string };
      return `product:${normalizeSku(sku) || ''}`;
    },
  }
);
