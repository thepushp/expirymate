import { makeProduct, TODAY } from '@/test-utils/fixtures';
import { DEFAULT_QUERY, filterInventory, type InventoryQuery } from '../inventory';

const items = [
  makeProduct({
    id: 'milk',
    name: 'Milk',
    brand: 'Amul',
    category: 'food',
    expiryDate: '2026-10-18',
    createdAt: '2026-10-02T00:00:00Z',
  }),
  makeProduct({
    id: 'aspirin',
    name: 'Aspirin',
    category: 'medicine',
    expiryDate: '2026-10-01',
    createdAt: '2026-10-03T00:00:00Z',
  }),
  makeProduct({
    id: 'rice',
    name: 'Rice',
    category: 'food',
    expiryDate: '2027-03-01',
    quantity: 1,
    createdAt: '2026-10-01T00:00:00Z',
  }),
  makeProduct({
    id: 'soap',
    name: 'Soap',
    category: 'personal_care',
    expiryDate: '2026-10-16',
    createdAt: '2026-10-04T00:00:00Z',
  }),
  makeProduct({
    id: 'old',
    name: 'Old jam',
    category: 'food',
    expiryDate: '2026-09-01',
    status: 'consumed',
  }),
  makeProduct({
    id: 'bin',
    name: 'Binned',
    category: 'food',
    expiryDate: '2026-09-02',
    status: 'discarded',
  }),
];
const run = (q: Partial<InventoryQuery>) =>
  filterInventory(items, { ...DEFAULT_QUERY, ...q }, TODAY, 7, 1).map((p) => p.id);

describe('filterInventory', () => {
  it('shows active items by nearest expiry by default', () => {
    expect(run({})).toEqual(['aspirin', 'soap', 'milk', 'rice']);
  });
  it('searches name and brand case-insensitively', () => {
    expect(run({ text: 'MIL' })).toEqual(['milk']);
    expect(run({ text: 'amul' })).toEqual(['milk']);
    expect(run({ text: 'zzz' })).toEqual([]);
  });
  it('filters by category and status', () => {
    expect(run({ category: 'food' })).toEqual(['milk', 'rice']);
    expect(run({ status: 'expired' })).toEqual(['aspirin']);
    expect(run({ status: 'today' })).toEqual(['soap']);
    expect(run({ status: 'soon' })).toEqual(['milk']);
    expect(run({ status: 'safe' })).toEqual(['rice']);
    expect(run({ status: 'low' })).toEqual(['rice']);
    expect(run({ category: 'food', status: 'safe', text: 'ri' })).toEqual(['rice']);
  });
  it('sorts by name and recently added', () => {
    expect(run({ sort: 'name' })).toEqual(['aspirin', 'milk', 'rice', 'soap']);
    expect(run({ sort: 'added' })).toEqual(['soap', 'aspirin', 'milk', 'rice']);
  });
  it('shows history separately', () => {
    expect(run({ lifecycle: 'consumed' })).toEqual(['old']);
    expect(run({ lifecycle: 'discarded' })).toEqual(['bin']);
  });
  it('stays fast with a large inventory', () => {
    const big = Array.from({ length: 5000 }, (_, i) =>
      makeProduct({ name: `Item ${i}`, expiryDate: `2027-0${(i % 9) + 1}-1${i % 9}` }),
    );
    const t = Date.now();
    const result = filterInventory(big, { ...DEFAULT_QUERY, text: 'item 4' }, TODAY, 7, 1);
    expect(result.length).toBeGreaterThan(100);
    expect(Date.now() - t).toBeLessThan(500);
  });
});
