import type { BarcodeCacheRepository } from '@/database/repositories/barcodeCacheRepository';
import { normalizeBarcode } from '@/domain/barcode';
import type { LookupResult, ProductProvider } from './types';

export const CACHE_FRESH_DAYS = 30;
const MS_PER_DAY = 86_400_000;

export interface LookupOptions {
  /** Skip a fresh cache entry and ask the provider again. */
  forceRefresh?: boolean;
}

export interface ProductLookupService {
  lookup(barcode: string, options?: LookupOptions): Promise<LookupResult>;
}

/**
 * Cache first, provider second. A stale entry is still returned when the provider is unreachable, so a previously
 * seen product keeps working offline. "Not found" results are not cached (the provider's data grows over time).
 */
export function createProductLookupService(deps: {
  provider: ProductProvider;
  cache: BarcodeCacheRepository;
  now: () => Date;
}): ProductLookupService {
  return {
    async lookup(input, options = {}) {
      const normalized = normalizeBarcode(input);
      if (!normalized.ok) return { status: 'error', reason: 'invalid_barcode' };
      const barcode = normalized.code;

      const cached = await deps.cache.get(barcode).catch(() => null);
      const ageDays = cached
        ? (deps.now().getTime() - Date.parse(cached.updatedAt)) / MS_PER_DAY
        : Infinity;
      const fresh = cached !== null && ageDays <= CACHE_FRESH_DAYS;
      if (cached && fresh && !options.forceRefresh) {
        return { status: 'found', product: cached.product, source: 'cache', stale: false };
      }

      const result = await deps.provider.lookup(barcode);
      if (result.status === 'found') {
        await deps.cache
          .upsert(result.product, deps.now().toISOString())
          .catch((e) => console.error('Cache write failed', e));
        return { status: 'found', product: result.product, source: 'network', stale: false };
      }
      if (cached && (result.status === 'error' || result.status === 'not_found')) {
        // Keep showing what we already know; flag it so the UI can offer a refresh.
        return { status: 'found', product: cached.product, source: 'cache', stale: true };
      }
      return result;
    },
  };
}
