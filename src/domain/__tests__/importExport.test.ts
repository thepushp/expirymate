import { makeProduct, NOW } from '@/test-utils/fixtures';
import { createBackup, csvCell, parseBackup, planImport, toCsv } from '../importExport';

describe('backup round trip', () => {
  it('exports and re-imports identical products', () => {
    const products = [
      makeProduct({ name: 'Aspirin', category: 'medicine', quantity: 10, unit: 'tablets' }),
    ];
    const result = parseBackup(JSON.stringify(createBackup(products, NOW)), NOW);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.rejected).toEqual([]);
      expect(result.value.products).toEqual(products);
    }
  });
});

describe('backup and image URLs', () => {
  const U = 'https://images.example/a.jpg';
  const parse = (p: unknown) =>
    parseBackup(
      JSON.stringify({ app: 'expirymate', schemaVersion: 1, exportedAt: 'x', products: [p] }),
      NOW,
    );

  it('round-trips the image URL', () => {
    const products = [makeProduct({ imageUrl: U })];
    const r = parseBackup(JSON.stringify(createBackup(products, NOW)), NOW);
    expect(r.ok && r.value.products[0].imageUrl).toBe(U);
  });

  it('imports older backups (no imageUrl) and drops non-https URLs', () => {
    const { imageUrl: _omit, ...legacy } = makeProduct({ id: 'legacy' });
    const old = parse(legacy);
    expect(old.ok && old.value.products[0].imageUrl).toBeNull();
    const bad = parse({ ...legacy, imageUrl: 'javascript:alert(1)' });
    expect(bad.ok && bad.value.rejected).toEqual([]);
    expect(bad.ok && bad.value.products[0].imageUrl).toBeNull();
  });
});

describe('parseBackup validation', () => {
  const file = (products: unknown[], extra = {}) =>
    JSON.stringify({ app: 'expirymate', schemaVersion: 1, exportedAt: 'x', products, ...extra });

  it('rejects non-JSON, foreign and newer files', () => {
    expect(parseBackup('nope', NOW)).toMatchObject({ ok: false });
    expect(parseBackup('{"a":1}', NOW)).toMatchObject({ ok: false });
    expect(parseBackup(file([], { schemaVersion: 99 }), NOW)).toMatchObject({ ok: false });
    expect(parseBackup(file([], { products: 'x' }), NOW)).toMatchObject({ ok: false });
  });

  it('reports invalid rows without dropping valid ones', () => {
    const good = makeProduct({ id: 'good' });
    const r = parseBackup(
      file([
        good,
        { ...good, id: 'bad', expiryDate: '2026-02-31' },
        'junk',
        { ...good, id: 'x', status: 'weird' },
        good,
      ]),
      NOW,
    );
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.products.map((p) => p.id)).toEqual(['good']);
      expect(r.value.rejected.map((x) => x.index)).toEqual([2, 3, 4, 5]);
      expect(r.value.rejected[3].reason.key).toBe('settings:import.reject.duplicateId');
    }
  });

  it('falls back to "other" for unknown categories', () => {
    const r = parseBackup(file([{ ...makeProduct({ id: 'z' }), category: 'gadgets' }]), NOW);
    expect(r.ok && r.value.products[0].category).toBe('other');
  });
});

describe('planImport', () => {
  it('separates new products from ones that already exist', () => {
    const a = makeProduct({ id: 'a' });
    const b = makeProduct({ id: 'b' });
    expect(planImport(new Set(['a']), [a, b])).toEqual({ added: [b], duplicates: [a] });
  });
});

describe('CSV', () => {
  it('escapes quotes, commas and newlines', () => {
    expect(csvCell('a,"b"\nc', true)).toBe('"a,""b""\nc"');
  });
  it('neutralises spreadsheet formulas in text fields only', () => {
    expect(csvCell('=SUM(A1)', true)).toBe("'=SUM(A1)");
    expect(csvCell(-3)).toBe('-3');
  });
  it('writes a header and one row per product', () => {
    const csv = toCsv([makeProduct({ name: 'Milk, whole' })]);
    const lines = csv.trim().split('\r\n');
    expect(lines).toHaveLength(2);
    expect(lines[0].startsWith('id,name,category')).toBe(true);
    expect(lines[1]).toContain('"Milk, whole"');
  });
});

describe('backup: manufacturing date and batch number', () => {
  it('round-trips both fields and writes backup version 2', () => {
    const products = [makeProduct({ manufacturingDate: '2026-08-22', batchNumber: 'AB12345' })];
    const file = createBackup(products, NOW);
    expect(file.schemaVersion).toBe(2);
    const r = parseBackup(JSON.stringify(file), NOW);
    expect(r.ok && r.value.products).toEqual(products);
  });

  it('still imports version 1 backups, with both fields empty', () => {
    const { manufacturingDate: _m, batchNumber: _b, ...legacy } = makeProduct({ id: 'old' });
    const r = parseBackup(
      JSON.stringify({ app: 'expirymate', schemaVersion: 1, exportedAt: 'x', products: [legacy] }),
      NOW,
    );
    expect(r.ok && r.value.rejected).toEqual([]);
    expect(r.ok && r.value.products[0]).toMatchObject({
      manufacturingDate: null,
      batchNumber: null,
    });
  });

  it('adds both columns to the CSV export', () => {
    const csv = toCsv([makeProduct({ manufacturingDate: '2026-08-22', batchNumber: 'AB12345' })]);
    expect(csv.split('\r\n')[0]).toContain('manufacturing_date,batch_number');
    expect(csv).toContain('2026-08-22,AB12345');
  });
});
