import { normalizeText, productKey } from './smartDefaults';
import type { Product, ProductInput } from './types';

type Candidate = Pick<ProductInput, 'name' | 'brand' | 'expiryDate' | 'batchNumber' | 'barcode'>;

/**
 * An active product that is almost certainly the same packet being added twice: same brand + name, same expiry
 * date, and no batch number or barcode that tells them apart. A different expiry date is a new batch, never a
 * duplicate. Returns the earliest such product.
 */
export function findDuplicate(products: readonly Product[], candidate: Candidate): Product | null {
  const key = productKey(candidate.name, candidate.brand);
  if (key === '') return null;
  const batch = normalizeText(candidate.batchNumber ?? '');
  const matches = products.filter((p) => {
    if (p.status !== 'active' || p.expiryDate !== candidate.expiryDate) return false;
    if (productKey(p.name, p.brand) !== key) return false;
    const otherBatch = normalizeText(p.batchNumber ?? '');
    if (batch !== '' && otherBatch !== '' && batch !== otherBatch) return false;
    if (candidate.barcode && p.barcode && candidate.barcode !== p.barcode) return false;
    return true;
  });
  matches.sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0));
  return matches[0] ?? null;
}
