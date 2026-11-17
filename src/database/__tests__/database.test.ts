import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { makeProduct } from '@/test-utils/fixtures';
import { closeTestDb, createMigratedTestDb, createTestDb } from '@/test-utils/testDb';
import { DEFAULT_SETTINGS } from '@/domain/types';
import { getSchemaVersion, LATEST_VERSION, MIGRATIONS, runMigrations } from '../migrations';
import { ProductRepository } from '../repositories/productRepository';
import { SettingsRepository } from '../repositories/settingsRepository';

describe('migrations', () => {
  it('creates the schema and is idempotent', async () => {
    const db = createTestDb();
    expect(await getSchemaVersion(db)).toBe(0);
    expect(await runMigrations(db)).toBe(LATEST_VERSION);
    expect(await runMigrations(db)).toBe(LATEST_VERSION);
    const idx = await db.getAllAsync<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type='index'",
    );
    expect(idx.map((i) => i.name)).toEqual(
      expect.arrayContaining(['idx_products_expiry', 'idx_products_status_expiry']),
    );
  });

  it('refuses a database from a newer app version', async () => {
    const db = createTestDb();
    await db.execAsync('PRAGMA user_version = 99');
    await expect(runMigrations(db)).rejects.toThrow(/newer/);
  });

  it('enforces constraints', async () => {
    const db = await createMigratedTestDb();
    const repo = new ProductRepository(db);
    await expect(repo.insert(makeProduct({ expiryDate: 'garbage' }))).rejects.toThrow();
    await expect(repo.insert(makeProduct({ name: '   ' }))).rejects.toThrow();
    await expect(repo.insert(makeProduct({ quantity: -1 }))).rejects.toThrow();
    await expect(repo.insert(makeProduct({ status: 'weird' as never }))).rejects.toThrow();
  });
});

describe('ProductRepository', () => {
  it('creates, reads, edits and deletes products', async () => {
    const repo = new ProductRepository(await createMigratedTestDb());
    const p = makeProduct({
      id: 'a',
      name: 'Milk',
      brand: 'Acme',
      quantity: 2,
      unit: 'l',
      reminderOffsets: [5, 1],
    });
    await repo.insert(p);
    expect(await repo.getById('a')).toEqual(p);

    const edited = { ...p, name: 'Oat milk', expiryDate: '2026-12-01', remindersEnabled: false };
    expect(await repo.update(edited)).toBe(true);
    expect(await repo.getById('a')).toEqual(edited);
    expect(await repo.update({ ...p, id: 'missing' })).toBe(false);

    expect(await repo.delete('a')).toBe(true);
    expect(await repo.delete('a')).toBe(false);
    expect(await repo.listAll()).toEqual([]);
  });

  it('keeps batches of the same product separate and orders by expiry', async () => {
    const repo = new ProductRepository(await createMigratedTestDb());
    await repo.insert(makeProduct({ id: 'late', name: 'Rice', expiryDate: '2027-05-01' }));
    await repo.insert(makeProduct({ id: 'early', name: 'Rice', expiryDate: '2026-11-01' }));
    expect((await repo.listAll()).map((p) => p.id)).toEqual(['early', 'late']);
  });

  it('records lifecycle changes and quantity updates', async () => {
    const repo = new ProductRepository(await createMigratedTestDb());
    await repo.insert(makeProduct({ id: 'a', quantity: 4 }));
    await repo.setStatus('a', 'consumed', '2026-10-16T10:00:00.000Z');
    expect(await repo.getById('a')).toMatchObject({
      status: 'consumed',
      statusChangedAt: '2026-10-16T10:00:00.000Z',
    });
    await repo.setStatus('a', 'active', '2026-10-17T10:00:00.000Z');
    expect(await repo.getById('a')).toMatchObject({ status: 'active', statusChangedAt: null });
    await repo.setQuantity('a', 1.5, '2026-10-17T11:00:00.000Z');
    expect(await repo.getById('a')).toMatchObject({
      quantity: 1.5,
      updatedAt: '2026-10-17T11:00:00.000Z',
    });
    expect(await repo.setStatus('nope', 'consumed', 'x')).toBe(false);
  });

  it('imports additively, skipping or replacing duplicates, atomically', async () => {
    const repo = new ProductRepository(await createMigratedTestDb());
    await repo.insert(makeProduct({ id: 'a', name: 'Local' }));
    const incoming = [makeProduct({ id: 'a', name: 'FromFile' }), makeProduct({ id: 'b' })];
    expect(await repo.importMany(incoming, false)).toEqual({ added: 1, replaced: 0, skipped: 1 });
    expect((await repo.getById('a'))?.name).toBe('Local');
    expect(await repo.importMany(incoming, true)).toEqual({ added: 0, replaced: 2, skipped: 0 });
    expect((await repo.getById('a'))?.name).toBe('FromFile');

    const bad = [makeProduct({ id: 'c' }), makeProduct({ id: 'd', expiryDate: 'bad' })];
    await expect(repo.importMany(bad, false)).rejects.toThrow();
    expect(await repo.getById('c')).toBeNull(); // rolled back
  });
});

describe('persistence across reinitialisation', () => {
  it('survives closing and reopening the database file', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'expirymate-'));
    const file = join(dir, 'test.db');
    try {
      const first = await createMigratedTestDb(file);
      await new ProductRepository(first).insert(makeProduct({ id: 'keep', name: 'Persisted' }));
      await new SettingsRepository(first).update({ warningDays: 10, theme: 'dark' });
      closeTestDb(first);

      const second = await createMigratedTestDb(file);
      expect((await new ProductRepository(second).getById('keep'))?.name).toBe('Persisted');
      expect(await new SettingsRepository(second).get()).toMatchObject({
        warningDays: 10,
        theme: 'dark',
      });
      closeTestDb(second);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('SettingsRepository', () => {
  it('returns defaults, merges patches and rejects invalid values', async () => {
    const repo = new SettingsRepository(await createMigratedTestDb());
    expect(await repo.get()).toEqual(DEFAULT_SETTINGS);
    const s = await repo.update({
      defaultReminderOffsets: [14, 2],
      overdueRepeat: true,
      reminderHour: 18,
    });
    expect(s).toMatchObject({
      defaultReminderOffsets: [14, 2],
      overdueRepeat: true,
      reminderHour: 18,
    });
    const bad = await repo.update({ reminderHour: 99, warningDays: 0, theme: 'neon' as never });
    expect(bad).toMatchObject({
      reminderHour: 18,
      warningDays: DEFAULT_SETTINGS.warningDays,
      theme: 'system',
    });
    expect(await repo.get()).toEqual(bad);
  });
});

describe('migration 2 (barcode)', () => {
  it('upgrades a version 1 database without losing products', async () => {
    const db = createTestDb();
    await runMigrations(db, MIGRATIONS.slice(0, 1));
    expect(await getSchemaVersion(db)).toBe(1);
    await db.runAsync(
      `INSERT INTO products (id, name, category, expiry_date, created_at, updated_at) VALUES ('old1', 'Old milk', 'food', '2026-12-01', 'x', 'x')`,
    );
    expect(await runMigrations(db)).toBe(LATEST_VERSION);
    const repo = new ProductRepository(db);
    expect(await repo.getById('old1')).toMatchObject({
      name: 'Old milk',
      barcode: null,
      expiryDate: '2026-12-01',
    });
    await repo.insert(makeProduct({ id: 'new1', barcode: '3017620422003' }));
    expect((await repo.getById('new1'))?.barcode).toBe('3017620422003');
  });

  it('finds active batches by barcode and keeps the cache separate from inventory', async () => {
    const db = await createMigratedTestDb();
    const repo = new ProductRepository(db);
    await repo.insert(makeProduct({ id: 'a', barcode: '3017620422003', expiryDate: '2026-12-01' }));
    await repo.insert(makeProduct({ id: 'b', barcode: '3017620422003', expiryDate: '2026-11-01' }));
    await repo.insert(makeProduct({ id: 'c', barcode: '3017620422003', status: 'consumed' }));
    await repo.insert(makeProduct({ id: 'd', barcode: null }));
    expect((await repo.findActiveByBarcode('3017620422003')).map((p) => p.id)).toEqual(['b', 'a']);
    await expect(repo.insert(makeProduct({ barcode: 'abc' }))).rejects.toThrow(); // constraint
    const rows = await db.getAllAsync('SELECT * FROM barcode_cache');
    expect(rows).toEqual([]);
  });
});

describe('migration 3 (product image URL)', () => {
  const URL = 'https://images.openfoodfacts.org/images/products/301/762/042/2003/front_en.jpg';

  it('upgrades a version 2 database, keeping products and reusing cached image URLs', async () => {
    const db = createTestDb();
    await runMigrations(db, MIGRATIONS.slice(0, 2));
    expect(await getSchemaVersion(db)).toBe(2);
    await db.runAsync(
      `INSERT INTO products (id, name, category, barcode, expiry_date, created_at, updated_at) VALUES
       ('scanned', 'Nutella', 'food', '3017620422003', '2026-12-01', 'x', 'x'),
       ('scanned2', 'Nutella again', 'food', '3017620422003', '2026-12-09', 'x', 'x'),
       ('uncached', 'Biscuits', 'food', '8901063010116', '2026-12-02', 'x', 'x'),
       ('manual', 'Homemade jam', 'food', NULL, '2026-12-03', 'x', 'x')`,
    );
    await db.runAsync(
      `INSERT INTO barcode_cache (barcode, provider, name, image_url, created_at, updated_at) VALUES ('3017620422003', 'openfoodfacts', 'Nutella', ?, 'x', 'x')`,
      [URL],
    );
    expect(await runMigrations(db)).toBe(LATEST_VERSION);
    expect(LATEST_VERSION).toBeGreaterThanOrEqual(3);

    const repo = new ProductRepository(db);
    const all = await repo.listAll();
    expect(all).toHaveLength(4);
    const byId = Object.fromEntries(all.map((p) => [p.id, p]));
    expect(byId.scanned).toMatchObject({
      name: 'Nutella',
      imageUrl: URL,
      expiryDate: '2026-12-01',
    });
    expect(byId.scanned2.imageUrl).toBe(URL);
    expect(byId.uncached.imageUrl).toBeNull();
    expect(byId.manual).toMatchObject({ name: 'Homemade jam', imageUrl: null });
  });

  it('stores, reads and preserves the image URL through edits', async () => {
    const repo = new ProductRepository(await createMigratedTestDb());
    const p = makeProduct({ id: 'img', imageUrl: URL, barcode: '3017620422003' });
    await repo.insert(p);
    expect((await repo.getById('img'))?.imageUrl).toBe(URL);
    await repo.update({ ...p, name: 'Renamed', quantity: 3 });
    expect(await repo.getById('img')).toMatchObject({
      name: 'Renamed',
      quantity: 3,
      imageUrl: URL,
    });
    await repo.setQuantity('img', 1, '2026-10-16T00:00:00.000Z');
    await repo.setStatus('img', 'consumed', '2026-10-16T00:00:00.000Z');
    expect((await repo.getById('img'))?.imageUrl).toBe(URL);
    await repo.insert(makeProduct({ id: 'plain' }));
    expect((await repo.getById('plain'))?.imageUrl).toBeNull();
  });
});

describe('migration 4 (manufacturing date and batch number)', () => {
  it('upgrades a version 3 database, keeping every product and leaving the new fields empty', async () => {
    const db = createTestDb();
    await runMigrations(db, MIGRATIONS.slice(0, 3));
    expect(await getSchemaVersion(db)).toBe(3);
    await db.runAsync(
      `INSERT INTO products (id, name, category, expiry_date, quantity, notes, created_at, updated_at) VALUES
       ('a', 'Milk', 'food', '2026-12-01', 2, 'note', 'x', 'x'),
       ('b', 'Aspirin', 'medicine', '2027-03-31', NULL, NULL, 'x', 'x')`,
    );
    expect(await runMigrations(db)).toBe(LATEST_VERSION);
    expect(LATEST_VERSION).toBeGreaterThanOrEqual(4);

    const all = await new ProductRepository(db).listAll();
    expect(all).toHaveLength(2);
    expect(all.find((p) => p.id === 'a')).toMatchObject({
      name: 'Milk',
      quantity: 2,
      notes: 'note',
      manufacturingDate: null,
      batchNumber: null,
    });
  });

  it('stores, reads and preserves both fields through edits', async () => {
    const repo = new ProductRepository(await createMigratedTestDb());
    const p = makeProduct({ id: 'm', manufacturingDate: '2026-08-22', batchNumber: 'AB12345' });
    await repo.insert(p);
    await repo.update({ ...p, name: 'Renamed' });
    await repo.setQuantity('m', 1, '2026-10-16T00:00:00.000Z');
    expect(await repo.getById('m')).toMatchObject({
      name: 'Renamed',
      manufacturingDate: '2026-08-22',
      batchNumber: 'AB12345',
    });
  });

  it('rejects a malformed manufacturing date at the database level', async () => {
    const repo = new ProductRepository(await createMigratedTestDb());
    await expect(repo.insert(makeProduct({ manufacturingDate: 'yesterday' }))).rejects.toThrow();
  });
});
