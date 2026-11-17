import { getExpiryStatus, isLowStock, type StatusKind } from './status';
import type { DateString, Lifecycle, Product } from './types';

export type StatusFilter = 'all' | 'expired' | 'today' | 'soon' | 'safe' | 'low';
export type SortKey = 'expiry' | 'name' | 'added';

export interface InventoryQuery {
  text: string;
  category: string | 'all';
  status: StatusFilter;
  sort: SortKey;
  /** Which lifecycle to show. History views are 'consumed' and 'discarded'. */
  lifecycle: Lifecycle;
}

export const DEFAULT_QUERY: InventoryQuery = {
  text: '',
  category: 'all',
  status: 'all',
  sort: 'expiry',
  lifecycle: 'active',
};

export function filterInventory(
  products: Product[],
  q: InventoryQuery,
  today: DateString,
  warningDays: number,
  lowStockThreshold: number,
): Product[] {
  const needle = q.text.trim().toLowerCase();
  const out = products.filter((p) => {
    if (p.status !== q.lifecycle) return false;
    if (q.category !== 'all' && p.category !== q.category) return false;
    if (
      needle &&
      !p.name.toLowerCase().includes(needle) &&
      !(p.brand ?? '').toLowerCase().includes(needle)
    ) {
      return false;
    }
    if (q.lifecycle === 'active') {
      if (q.status === 'low') return isLowStock(p, lowStockThreshold);
      if (q.status !== 'all') {
        const kind: StatusKind = getExpiryStatus(p, today, warningDays).kind;
        // "Expiring soon" is everything inside the warning window, today included, so it matches what Home counts.
        // "Expires today" remains available as the narrower choice.
        const matches =
          q.status === 'soon' ? kind === 'soon' || kind === 'today' : kind === q.status;
        if (!matches) return false;
      }
    }
    return true;
  });
  const byName = (a: Product, b: Product) => a.name.localeCompare(b.name);
  out.sort((a, b) => {
    if (q.sort === 'name') return byName(a, b) || a.expiryDate.localeCompare(b.expiryDate);
    if (q.sort === 'added') return b.createdAt.localeCompare(a.createdAt) || byName(a, b);
    return a.expiryDate.localeCompare(b.expiryDate) || byName(a, b);
  });
  return out;
}
