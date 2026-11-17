import { consumeQuantity, canTransition, setQuantity } from '../lifecycle';
import { validateDraft, type ProductDraft, parseNumber } from '../validation';

const draft = (o: Partial<ProductDraft> = {}): ProductDraft => ({
  name: 'Milk',
  category: 'food',
  brand: '',
  barcode: '',
  imageUrl: '',
  expiryDate: '2026-10-20',
  purchaseDate: '',
  manufacturingDate: '',
  batchNumber: '',
  quantity: '',
  unit: '',
  lowStockThreshold: '',
  storageLocation: '',
  notes: '',
  remindersEnabled: true,
  reminderOffsets: [0, 7, 3],
  ...o,
});

describe('validateDraft', () => {
  it('accepts a minimal draft and normalises it', () => {
    const r = validateDraft(draft({ name: '  Milk  ' }));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.name).toBe('Milk');
      expect(r.value.brand).toBeNull();
      expect(r.value.reminderOffsets).toEqual([7, 3, 0]);
    }
  });

  it.each([
    [{ name: '   ' }, 'name'],
    [{ category: 'bogus' }, 'category'],
    [{ expiryDate: '' }, 'expiryDate'],
    [{ expiryDate: '2026-02-30' }, 'expiryDate'],
    [{ purchaseDate: '2026-13-01' }, 'purchaseDate'],
    [{ purchaseDate: '2026-10-25' }, 'purchaseDate'],
    [{ quantity: 'abc' }, 'quantity'],
    [{ quantity: '-2' }, 'quantity'],
    [{ quantity: '99999999' }, 'quantity'],
    [{ unit: 'pieces' }, 'quantity'],
    [{ lowStockThreshold: '1' }, 'lowStockThreshold'],
    [{ reminderOffsets: [3, 3] }, 'reminderOffsets'],
    [{ reminderOffsets: [-1] }, 'reminderOffsets'],
    [{ reminderOffsets: [1, 2, 3, 4, 5, 6] }, 'reminderOffsets'],
    [{ reminderOffsets: [1.5] }, 'reminderOffsets'],
  ])('rejects %j on %s', (override, field) => {
    const r = validateDraft(draft(override as Partial<ProductDraft>));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors).toHaveProperty(field);
  });

  it('parses decimal quantities including comma input', () => {
    expect(parseNumber('0,5')).toBe(0.5);
    expect(parseNumber('2')).toBe(2);
    expect(parseNumber('1e3')).toBeNull();
    expect(parseNumber('')).toBeNull();
    const r = validateDraft(draft({ quantity: '2.5', unit: 'kg' }));
    expect(r.ok && r.value.quantity).toBe(2.5);
  });
});

describe('lifecycle and quantity', () => {
  it('only allows sensible transitions', () => {
    expect(canTransition('active', 'consumed')).toBe(true);
    expect(canTransition('active', 'discarded')).toBe(true);
    expect(canTransition('consumed', 'active')).toBe(true);
    expect(canTransition('consumed', 'discarded')).toBe(false);
    expect(canTransition('active', 'active')).toBe(false);
  });

  it('supports partial consumption and detects depletion', () => {
    expect(consumeQuantity({ quantity: 5 }, 2)).toEqual({ ok: true, quantity: 3, depleted: false });
    expect(consumeQuantity({ quantity: 0.3 }, 0.1)).toEqual({
      ok: true,
      quantity: 0.2,
      depleted: false,
    });
    expect(consumeQuantity({ quantity: 2 }, 2)).toEqual({ ok: true, quantity: 0, depleted: true });
  });

  it('rejects impossible consumption', () => {
    expect(consumeQuantity({ quantity: 2 }, 3).ok).toBe(false);
    expect(consumeQuantity({ quantity: 2 }, 0).ok).toBe(false);
    expect(consumeQuantity({ quantity: 2 }, NaN).ok).toBe(false);
    expect(consumeQuantity({ quantity: null }, 1).ok).toBe(false);
    expect(setQuantity(-1).ok).toBe(false);
    expect(setQuantity(4)).toEqual({ ok: true, quantity: 4, depleted: false });
  });
});

describe('validateDraft: manufacturing date and batch number', () => {
  it('treats empty values as null', () => {
    const r = validateDraft(draft());
    expect(r.ok && r.value.manufacturingDate).toBeNull();
    expect(r.ok && r.value.batchNumber).toBeNull();
  });

  it('keeps trimmed values', () => {
    const r = validateDraft(
      draft({
        manufacturingDate: '2026-08-22',
        batchNumber: '  AB12345 ',
        expiryDate: '2026-11-22',
      }),
    );
    expect(r.ok && r.value.manufacturingDate).toBe('2026-08-22');
    expect(r.ok && r.value.batchNumber).toBe('AB12345');
  });

  it.each([
    [{ manufacturingDate: '2026-02-30' }, 'manufacturingDate'],
    [{ manufacturingDate: '2026-10-25' }, 'manufacturingDate'], // after the 2026-10-20 expiry
    [{ batchNumber: 'X'.repeat(51) }, 'batchNumber'],
  ])('rejects %j', (o, field) => {
    const r = validateDraft(draft(o));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.errors)).toContain(field);
  });
});
