import type { CategoryKey } from '@/domain/types';

/** Normalised product metadata from an external provider. Never contains an expiry date. */
export interface ProductMetadata {
  barcode: string;
  provider: string;
  name: string | null;
  brand: string | null;
  imageUrl: string | null;
  /** Free-text package size from the provider, e.g. "400 g". Informational only. */
  packageSize: string | null;
  category: CategoryKey;
  categoryTags: string[];
}

export type LookupFailure =
  'network' | 'timeout' | 'rate_limited' | 'server' | 'bad_response' | 'invalid_barcode';

export type ProviderResult =
  | { status: 'found'; product: ProductMetadata }
  | { status: 'not_found' }
  | { status: 'error'; reason: LookupFailure };

export interface ProductProvider {
  lookup(barcode: string): Promise<ProviderResult>;
}

export type LookupResult =
  | { status: 'found'; product: ProductMetadata; source: 'cache' | 'network'; stale: boolean }
  | { status: 'not_found' }
  | { status: 'error'; reason: LookupFailure };
