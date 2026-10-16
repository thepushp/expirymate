import { daysBetween } from './dates';
import { msg, type Msg } from './messages';
import type { DateString, Product } from './types';

export type StatusKind = 'expired' | 'today' | 'soon' | 'safe' | 'consumed' | 'discarded';
export type Severity = 'danger' | 'warning' | 'ok' | 'neutral';

export interface ExpiryStatus {
  kind: StatusKind;
  /** Negative when expired. Null for consumed/discarded items. */
  daysUntil: number | null;
  label: Msg;
  severity: Severity;
}

export function getExpiryStatus(
  product: Pick<Product, 'status' | 'expiryDate'>,
  today: DateString,
  warningDays: number,
): ExpiryStatus {
  if (product.status === 'consumed') {
    return {
      kind: 'consumed',
      daysUntil: null,
      label: msg('common:status.consumed'),
      severity: 'neutral',
    };
  }
  if (product.status === 'discarded') {
    return {
      kind: 'discarded',
      daysUntil: null,
      label: msg('common:status.discarded'),
      severity: 'neutral',
    };
  }
  const days = daysBetween(today, product.expiryDate);
  if (days < 0) {
    return {
      kind: 'expired',
      daysUntil: days,
      label:
        days === -1
          ? msg('common:status.expiredYesterday')
          : msg('common:status.expiredDaysAgo', { count: -days }),
      severity: 'danger',
    };
  }
  if (days === 0) {
    return {
      kind: 'today',
      daysUntil: 0,
      label: msg('common:status.expiresToday'),
      severity: 'danger',
    };
  }
  if (days <= warningDays) {
    return {
      kind: 'soon',
      daysUntil: days,
      label:
        days === 1
          ? msg('common:status.expiresTomorrow')
          : msg('common:status.expiresInDays', { count: days }),
      severity: 'warning',
    };
  }
  return {
    kind: 'safe',
    daysUntil: days,
    label: msg('common:status.safe', { count: days }),
    severity: 'ok',
  };
}

export function isLowStock(
  product: Pick<Product, 'status' | 'quantity' | 'lowStockThreshold'>,
  globalThreshold: number,
): boolean {
  if (product.status !== 'active' || product.quantity === null) return false;
  const threshold = product.lowStockThreshold ?? globalThreshold;
  return product.quantity <= threshold;
}

export function compareByUrgency(
  a: Pick<Product, 'expiryDate' | 'name'>,
  b: Pick<Product, 'expiryDate' | 'name'>,
) {
  if (a.expiryDate !== b.expiryDate) return a.expiryDate < b.expiryDate ? -1 : 1;
  return a.name.localeCompare(b.name);
}

export interface DashboardSummary {
  activeCount: number;
  expiringSoon: Product[];
  expired: Product[];
  lowStock: Product[];
  upcoming: Product[];
}

export function summarize(
  products: Product[],
  today: DateString,
  warningDays: number,
  lowStockThreshold: number,
): DashboardSummary {
  const active = products.filter((p) => p.status === 'active').sort(compareByUrgency);
  const withKind = active.map((p) => ({ p, kind: getExpiryStatus(p, today, warningDays).kind }));
  return {
    activeCount: active.length,
    expiringSoon: withKind.filter((x) => x.kind === 'today' || x.kind === 'soon').map((x) => x.p),
    expired: withKind.filter((x) => x.kind === 'expired').map((x) => x.p),
    lowStock: active.filter((p) => isLowStock(p, lowStockThreshold)),
    upcoming: withKind.filter((x) => x.kind !== 'expired').map((x) => x.p),
  };
}
