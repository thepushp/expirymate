import type { Product } from '../types';
import { makeProduct } from '@/test-utils/fixtures';
import { findDuplicate } from '../duplicates';

const EXP = '2026-11-16';
const have = (o: Partial<Product> = {}) =>
  makeProduct({ name: 'Milk', brand: null, expiryDate: EXP, ...o });
const candidate = (o: Partial<Parameters<typeof findDuplicate>[1]> = {}) => ({
  name: 'Milk',
  brand: null,
  expiryDate: EXP,
  batchNumber: null,
  barcode: null,
  ...o,
});

describe('findDuplicate', () => {
  it('matches the same name and expiry date', () => {
    const p = have({ id: 'a' });
    expect(findDuplicate([p], candidate())?.id).toBe('a');
  });

  it('ignores capitalization, spacing and punctuation in the name', () => {
    expect(findDuplicate([have({ id: 'a' })], candidate({ name: '  MILK! ' }))?.id).toBe('a');
  });

  it('a different expiry date is a new batch, not a duplicate', () => {
    expect(findDuplicate([have()], candidate({ expiryDate: '2026-12-01' }))).toBeNull();
  });

  it('different brands are different products', () => {
    const list = [have({ brand: 'Amul' })];
    expect(findDuplicate(list, candidate({ brand: 'Mother Dairy' }))).toBeNull();
    expect(findDuplicate(list, candidate({ brand: 'amul' }))).not.toBeNull();
  });

  it('folds the brand in like Smart Defaults does ("Milk"+Amul is "Amul Milk")', () => {
    expect(
      findDuplicate([have({ name: 'Amul Milk' })], candidate({ brand: 'Amul' })),
    ).not.toBeNull();
  });

  it('similar but different names are not duplicates', () => {
    expect(findDuplicate([have({ name: 'Milk Chocolate' })], candidate())).toBeNull();
    expect(findDuplicate([have({ name: 'Milk' })], candidate({ name: 'Milkshake' }))).toBeNull();
  });

  it('only active products count', () => {
    expect(findDuplicate([have({ status: 'consumed' })], candidate())).toBeNull();
    expect(findDuplicate([have({ status: 'discarded' })], candidate())).toBeNull();
  });

  it('different batch numbers are different batches; a missing one still matches', () => {
    const list = [have({ batchNumber: 'AB1' })];
    expect(findDuplicate(list, candidate({ batchNumber: 'AB2' }))).toBeNull();
    expect(findDuplicate(list, candidate({ batchNumber: 'ab1' }))).not.toBeNull();
    expect(findDuplicate(list, candidate({ batchNumber: null }))).not.toBeNull();
    expect(findDuplicate([have()], candidate({ batchNumber: 'AB2' }))).not.toBeNull();
  });

  it('different barcodes are different products; a missing one still matches', () => {
    const list = [have({ barcode: '111' })];
    expect(findDuplicate(list, candidate({ barcode: '222' }))).toBeNull();
    expect(findDuplicate(list, candidate({ barcode: '111' }))).not.toBeNull();
    expect(findDuplicate(list, candidate({ barcode: null }))).not.toBeNull();
  });

  it('returns the earliest of several matches', () => {
    const a = have({ id: 'late', createdAt: '2026-10-05T00:00:00.000Z' });
    const b = have({ id: 'early', createdAt: '2026-10-01T00:00:00.000Z' });
    expect(findDuplicate([a, b], candidate())?.id).toBe('early');
  });

  it('finds nothing in an empty inventory', () => {
    expect(findDuplicate([], candidate())).toBeNull();
  });
});
