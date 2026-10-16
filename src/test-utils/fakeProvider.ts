import type { ProductProvider, ProviderResult } from '@/services/lookup/types';

export interface FakeProvider extends ProductProvider {
  calls: string[];
  /** Results are consumed in order; the last one repeats. */
  results: ProviderResult[];
}

export function createFakeProvider(
  results: ProviderResult[] = [{ status: 'not_found' }],
): FakeProvider {
  const fake: FakeProvider = {
    calls: [],
    results,
    async lookup(barcode) {
      fake.calls.push(barcode);
      return fake.results[Math.min(fake.calls.length - 1, fake.results.length - 1)];
    },
  };
  return fake;
}
