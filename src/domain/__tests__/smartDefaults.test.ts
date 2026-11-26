import type { Product } from '../types';
import { makeProduct } from '@/test-utils/fixtures';
import type { ProductDraft } from '../validation';
import {
  MIN_QUERY_LENGTH,
  buildProfiles,
  findProfileByBarcode,
  normalizeText,
  planApply,
  searchProfiles,
  valuesFor,
  type DefaultsProfile,
} from '../smartDefaults';

let day = 0;
/** A batch created `day` days after the previous call, so recency is deterministic. */
function batch(overrides: Partial<Product> = {}): Product {
  day += 1;
  const iso = `2026-01-${String(day).padStart(2, '0')}T08:00:00.000Z`;
  return makeProduct({ createdAt: iso, updatedAt: iso, ...overrides });
}

beforeEach(() => {
  day = 0;
});

describe('normalizeText', () => {
  it('lowercases, drops punctuation and collapses spaces', () => {
    expect(normalizeText('  Amul   MILK! ')).toBe('amul milk');
  });
  it('strips Latin accents', () => {
    expect(normalizeText('Café')).toBe('cafe');
  });
  it('keeps Devanagari letters and vowel signs', () => {
    expect(normalizeText('दूध')).toBe('दूध');
  });
});

describe('buildProfiles', () => {
  it('first-time user: no history means no profiles and no suggestions', () => {
    expect(buildProfiles([])).toEqual([]);
    expect(searchProfiles([], 'milk')).toEqual([]);
  });

  it('groups batches of the same product case- and space-insensitively', () => {
    const profiles = buildProfiles([
      batch({ name: 'Amul Milk' }),
      batch({ name: 'amul  milk', brand: null }),
    ]);
    expect(profiles).toHaveLength(1);
    expect(profiles[0].batchCount).toBe(2);
  });

  it('merges "Milk" with brand Amul and "Amul Milk" into one profile labelled "Amul Milk"', () => {
    const profiles = buildProfiles([
      batch({ name: 'Milk', brand: 'Amul' }),
      batch({ name: 'Amul Milk', brand: 'Amul' }),
      batch({ name: 'Amul Milk' }),
    ]);
    expect(profiles).toHaveLength(1);
    expect(profiles[0].label).toBe('Amul Milk');
    expect(profiles[0].batchCount).toBe(3);
  });

  it('keeps different brands and different products apart', () => {
    const profiles = buildProfiles([
      batch({ name: 'Milk', brand: 'Amul' }),
      batch({ name: 'Milk', brand: 'Mother Dairy' }),
      batch({ name: 'Milk Chocolate' }),
    ]);
    expect(profiles).toHaveLength(3);
    expect(searchProfiles(profiles, 'milk')).toHaveLength(3);
    expect(searchProfiles(profiles, 'amul').map((p) => p.label)).toEqual(['Amul Milk']);
  });

  it('counts consumed and discarded batches', () => {
    const [p] = buildProfiles([
      batch({ name: 'Rice', storageLocation: 'Pantry', status: 'consumed' }),
      batch({ name: 'Rice', storageLocation: 'Pantry', status: 'discarded' }),
    ]);
    expect(p.batchCount).toBe(2);
    expect(p.storageLocation).toBe('Pantry');
  });

  describe('learning', () => {
    const rice = (o: Partial<Product>) => batch({ name: 'Rice', ...o });

    it('uses the most frequent value of the last 5 batches', () => {
      const [p] = buildProfiles([
        ...[1, 2, 3, 4].map(() => rice({ storageLocation: 'Refrigerator' })),
        rice({ storageLocation: 'Pantry' }),
      ]);
      expect(p.storageLocation).toBe('Refrigerator');
    });

    it('breaks ties in favour of the most recent batch', () => {
      const [p] = buildProfiles([
        rice({ storageLocation: 'Pantry' }),
        rice({ storageLocation: 'Pantry' }),
        rice({ storageLocation: 'Refrigerator' }),
        rice({ storageLocation: 'Refrigerator' }),
      ]);
      expect(p.storageLocation).toBe('Refrigerator');
    });

    it('does not let one unusual entry override a habit', () => {
      const [p] = buildProfiles([
        rice({ storageLocation: 'Pantry' }),
        rice({ storageLocation: 'Pantry' }),
        rice({ storageLocation: 'Freezer' }),
      ]);
      expect(p.storageLocation).toBe('Pantry');
    });

    it('ignores batches older than the window of 5', () => {
      const [p] = buildProfiles([
        ...[1, 2, 3].map(() => rice({ storageLocation: 'Freezer' })),
        ...[1, 2, 3, 4, 5].map(() => rice({ storageLocation: 'Pantry' })),
      ]);
      expect(p.storageLocation).toBe('Pantry');
    });

    it('never lets a missing value override an earlier one', () => {
      const [p] = buildProfiles([
        rice({ storageLocation: 'Pantry' }),
        rice({ storageLocation: null }),
      ]);
      expect(p.storageLocation).toBe('Pantry');
    });

    it('chooses quantity and unit as a pair', () => {
      const [p] = buildProfiles([
        rice({ quantity: 500, unit: 'ml' }),
        rice({ quantity: 1, unit: 'l' }),
        rice({ quantity: 500, unit: 'ml' }),
      ]);
      expect([p.quantity, p.unit]).toEqual([500, 'ml']);
    });

    it('has no low-stock threshold without a quantity', () => {
      const [p] = buildProfiles([rice({ quantity: null, lowStockThreshold: 2 })]);
      expect(p.lowStockThreshold).toBeNull();
      const [q] = buildProfiles([rice({ quantity: 3, unit: 'kg', lowStockThreshold: 2 })]);
      expect(q.lowStockThreshold).toBe(2);
    });

    it('chooses the reminder toggle and offsets as a pair', () => {
      const [p] = buildProfiles([
        rice({ remindersEnabled: false, reminderOffsets: [] }),
        rice({ remindersEnabled: true, reminderOffsets: [7, 3, 0] }),
        rice({ remindersEnabled: false, reminderOffsets: [] }),
      ]);
      expect(p.remindersEnabled).toBe(false);
      expect(p.reminderOffsets).toEqual([]);
    });

    it('uses the name and category of the most recent batch/mode', () => {
      const [p] = buildProfiles([
        rice({ name: 'rice', category: 'other' }),
        rice({ name: 'Rice', category: 'food' }),
        rice({ name: 'RICE', category: 'food' }),
      ]);
      expect(p.name).toBe('RICE');
      expect(p.category).toBe('food');
    });
  });

  describe('barcode', () => {
    it('keeps a single shared barcode and the newest picture', () => {
      const [p] = buildProfiles([
        batch({ name: 'Tea', barcode: '111', imageUrl: 'https://x/old.png' }),
        batch({ name: 'Tea', barcode: '111', imageUrl: 'https://x/new.png' }),
      ]);
      expect(p.barcode).toBe('111');
      expect(p.imageUrl).toBe('https://x/new.png');
    });

    it('drops barcode and picture when batches disagree', () => {
      const [p] = buildProfiles([
        batch({ name: 'Tea', barcode: '111', imageUrl: 'https://x/a.png' }),
        batch({ name: 'Tea', barcode: '222', imageUrl: 'https://x/b.png' }),
      ]);
      expect(p.barcode).toBeNull();
      expect(p.imageUrl).toBeNull();
      expect(p.barcodes).toHaveLength(2);
    });

    it('finds a profile by any of its barcodes, newest first, or null', () => {
      const profiles = buildProfiles([
        batch({ name: 'Tea', barcode: '111' }),
        batch({ name: 'Tea', barcode: '222' }),
        batch({ name: 'Coffee', barcode: '222' }),
      ]);
      expect(findProfileByBarcode(profiles, '111')?.label).toBe('Tea');
      expect(findProfileByBarcode(profiles, '222')?.label).toBe('Coffee');
      expect(findProfileByBarcode(profiles, '999')).toBeNull();
    });
  });
});

describe('searchProfiles', () => {
  const profiles = () =>
    buildProfiles([
      batch({ name: 'Milk', brand: 'Amul' }),
      batch({ name: 'Amul Milk' }),
      batch({ name: 'Milk', brand: 'Mother Dairy' }),
      batch({ name: 'Almond Milk' }),
      batch({ name: 'दूध पैकेट' }),
    ]);

  it('matches regardless of case, spacing and punctuation', () => {
    expect(searchProfiles(profiles(), '  amul   MILK! ').map((p) => p.label)).toEqual([
      'Amul Milk',
    ]);
  });

  it('matches word prefixes only', () => {
    expect(searchProfiles(profiles(), 'mil').length).toBe(3);
    expect(searchProfiles(profiles(), 'ilk')).toEqual([]);
  });

  it(`needs at least ${MIN_QUERY_LENGTH} characters`, () => {
    expect(searchProfiles(profiles(), 'm')).toEqual([]);
    expect(searchProfiles(profiles(), '  ')).toEqual([]);
  });

  it('finds Hindi names', () => {
    expect(searchProfiles(profiles(), 'दूध').map((p) => p.label)).toEqual(['दूध पैकेट']);
  });

  it('never throws on regex or SQL characters', () => {
    expect(searchProfiles(profiles(), 'a(b%')).toEqual([]);
    expect(searchProfiles(profiles(), '.*')).toEqual([]);
  });

  it('ranks exact, then starts-with, then word-prefix, then history, then recency', () => {
    const ps = buildProfiles([
      batch({ name: 'Milk Chocolate' }),
      batch({ name: 'Almond Milk' }),
      batch({ name: 'Milk' }),
      batch({ name: 'Oat Milk' }),
      batch({ name: 'Oat Milk' }),
    ]);
    expect(searchProfiles(ps, 'milk').map((p) => p.label)).toEqual([
      'Milk',
      'Milk Chocolate',
      'Oat Milk', // two batches beats one
      'Almond Milk',
    ]);
  });

  it('respects the limit (default 5)', () => {
    const many = buildProfiles(Array.from({ length: 8 }, (_, i) => batch({ name: `Milk ${i}` })));
    expect(searchProfiles(many, 'milk')).toHaveLength(5);
    expect(searchProfiles(many, 'milk', 2)).toHaveLength(2);
  });
});

describe('planApply', () => {
  const baseDraft = (o: Partial<ProductDraft> = {}): ProductDraft => ({
    name: 'Amul Milk',
    category: '',
    brand: '',
    barcode: '',
    imageUrl: '',
    expiryDate: '',
    purchaseDate: '2026-10-16',
    manufacturingDate: '',
    batchNumber: '',
    quantity: '',
    unit: '',
    lowStockThreshold: '',
    storageLocation: '',
    notes: '',
    remindersEnabled: true,
    reminderOffsets: [7, 3, 0],
    ...o,
  });
  const opts = { defaultReminderOffsets: [7, 3, 0] };
  const full = (): DefaultsProfile =>
    buildProfiles([
      batch({
        name: 'Milk',
        brand: 'Amul',
        category: 'food',
        quantity: 2,
        unit: 'l',
        lowStockThreshold: 1,
        storageLocation: 'Refrigerator',
        remindersEnabled: true,
        reminderOffsets: [5],
      }),
    ])[0];

  it('fills every empty field and never touches dates', () => {
    const plan = planApply(baseDraft(), full(), opts);
    expect(plan.fill.sort()).toEqual(
      ['brand', 'category', 'lowStockThreshold', 'quantity', 'reminders', 'storageLocation'].sort(),
    );
    expect(plan.conflicts).toEqual([]);
    const forbidden = ['expiryDate', 'purchaseDate', 'manufacturingDate', 'batchNumber', 'notes'];
    for (const f of plan.fill) {
      for (const k of Object.keys(valuesFor(f, full()))) expect(forbidden).not.toContain(k);
    }
  });

  it('turns profile values into draft strings', () => {
    const p = full();
    expect(valuesFor('quantity', p)).toEqual({ quantity: '2', unit: 'l' });
    expect(valuesFor('lowStockThreshold', p)).toEqual({ lowStockThreshold: '1' });
    expect(valuesFor('reminders', p)).toEqual({ remindersEnabled: true, reminderOffsets: [5] });
    expect(valuesFor('brand', p)).toEqual({ brand: 'Amul' });
  });

  it('skips fields the profile does not know', () => {
    const p = buildProfiles([batch({ name: 'Rice' })])[0];
    const plan = planApply(baseDraft(), p, opts);
    expect(plan.fill).not.toContain('brand');
    expect(plan.fill).not.toContain('storageLocation');
    expect(plan.fill).not.toContain('quantity');
    expect(plan.fill).not.toContain('lowStockThreshold');
  });

  it('a typed value that differs is a conflict; an identical one is neither', () => {
    const differs = planApply(baseDraft({ brand: 'Nestle' }), full(), opts);
    expect(differs.conflicts).toEqual(['brand']);
    expect(differs.fill).not.toContain('brand');
    const same = planApply(baseDraft({ brand: ' amul ' }), full(), opts);
    expect(same.conflicts).toEqual([]);
    expect(same.fill).not.toContain('brand');
  });

  it('quantity counts as typed when either quantity or unit is filled', () => {
    expect(planApply(baseDraft({ unit: 'kg' }), full(), opts).conflicts).toEqual(['quantity']);
    expect(planApply(baseDraft({ quantity: '9' }), full(), opts).conflicts).toEqual(['quantity']);
    expect(planApply(baseDraft({ quantity: '2', unit: 'l' }), full(), opts).conflicts).toEqual([]);
  });

  it('reminders: untouched defaults are filled, changed ones conflict, equal ones are neither', () => {
    expect(planApply(baseDraft(), full(), opts).fill).toContain('reminders');
    const changed = planApply(baseDraft({ reminderOffsets: [1] }), full(), opts);
    expect(changed.conflicts).toEqual(['reminders']);
    const off = planApply(baseDraft({ remindersEnabled: false }), full(), opts);
    expect(off.conflicts).toEqual(['reminders']);
    const equal = planApply(baseDraft({ reminderOffsets: [5] }), full(), opts);
    expect(equal.conflicts).toEqual([]);
    expect(equal.fill).not.toContain('reminders');
  });
});
