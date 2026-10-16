import { makeProduct, TODAY } from '@/test-utils/fixtures';
import { getExpiryStatus, isLowStock, summarize } from '../status';

const s = (expiryDate: string, extra = {}) =>
  getExpiryStatus(makeProduct({ expiryDate, ...extra }), TODAY, 7);

describe('getExpiryStatus', () => {
  it('classifies by calendar day', () => {
    expect(s('2026-10-15').kind).toBe('expired');
    expect(s('2026-10-15').label).toBe('Expired yesterday');
    expect(s('2026-10-10').label).toBe('Expired 6 days ago');
    expect(s('2026-10-16')).toMatchObject({
      kind: 'today',
      label: 'Expires today',
      severity: 'danger',
    });
    expect(s('2026-10-17')).toMatchObject({
      kind: 'soon',
      label: 'Expires tomorrow',
      severity: 'warning',
    });
    expect(s('2026-10-23')).toMatchObject({ kind: 'soon', daysUntil: 7 });
    expect(s('2026-10-24')).toMatchObject({ kind: 'safe', daysUntil: 8, severity: 'ok' });
  });

  it('honours a custom warning period', () => {
    const p = makeProduct({ expiryDate: '2026-10-30' });
    expect(getExpiryStatus(p, TODAY, 7).kind).toBe('safe');
    expect(getExpiryStatus(p, TODAY, 14).kind).toBe('soon');
  });

  it('handles year-end and leap-day expiry', () => {
    expect(getExpiryStatus(makeProduct({ expiryDate: '2027-01-01' }), '2026-12-31', 7).label).toBe(
      'Expires tomorrow',
    );
    expect(getExpiryStatus(makeProduct({ expiryDate: '2028-02-29' }), '2028-02-28', 7).label).toBe(
      'Expires tomorrow',
    );
    expect(getExpiryStatus(makeProduct({ expiryDate: '2027-02-28' }), '2027-03-01', 7).kind).toBe(
      'expired',
    );
  });

  it('reports consumed and discarded regardless of date', () => {
    expect(s('2020-01-01', { status: 'consumed' }).kind).toBe('consumed');
    expect(s('2020-01-01', { status: 'discarded' }).kind).toBe('discarded');
  });
});

describe('low stock and summary', () => {
  it('uses the product threshold, falling back to the global one', () => {
    expect(isLowStock(makeProduct({ quantity: 1 }), 1)).toBe(true);
    expect(isLowStock(makeProduct({ quantity: 2 }), 1)).toBe(false);
    expect(isLowStock(makeProduct({ quantity: 2, lowStockThreshold: 3 }), 1)).toBe(true);
    expect(isLowStock(makeProduct({ quantity: null }), 1)).toBe(false);
    expect(isLowStock(makeProduct({ quantity: 0, status: 'consumed' }), 1)).toBe(false);
  });

  it('excludes consumed/discarded from active counts and orders by urgency', () => {
    const a = makeProduct({ expiryDate: '2026-10-20' });
    const b = makeProduct({ expiryDate: '2026-10-10' });
    const c = makeProduct({ expiryDate: '2026-10-16' });
    const d = makeProduct({ expiryDate: '2026-12-01', quantity: 1 });
    const gone = makeProduct({ expiryDate: '2026-10-11', status: 'consumed' });
    const sum = summarize([a, b, c, d, gone], TODAY, 7, 1);
    expect(sum.activeCount).toBe(4);
    expect(sum.expired).toEqual([b]);
    expect(sum.expiringSoon).toEqual([c, a]);
    expect(sum.upcoming).toEqual([c, a, d]);
    expect(sum.lowStock).toEqual([d]);
  });
});
