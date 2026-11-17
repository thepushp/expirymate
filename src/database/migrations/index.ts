import type { Db } from '../db';

export interface Migration {
  version: number;
  description: string;
  sql: string;
}

/** Append-only. Never edit a migration that has shipped; add a new one. */
export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    description: 'products and settings',
    sql: `
      CREATE TABLE products (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL CHECK (length(trim(name)) > 0),
        category TEXT NOT NULL,
        brand TEXT,
        expiry_date TEXT NOT NULL CHECK (expiry_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
        purchase_date TEXT CHECK (purchase_date IS NULL OR purchase_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
        quantity REAL CHECK (quantity IS NULL OR quantity >= 0),
        unit TEXT,
        low_stock_threshold REAL CHECK (low_stock_threshold IS NULL OR low_stock_threshold >= 0),
        storage_location TEXT,
        notes TEXT,
        reminders_enabled INTEGER NOT NULL DEFAULT 1 CHECK (reminders_enabled IN (0, 1)),
        reminder_offsets TEXT NOT NULL DEFAULT '[7,3,0]',
        status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'consumed', 'discarded')),
        status_changed_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX idx_products_expiry ON products (expiry_date);
      CREATE INDEX idx_products_status ON products (status);
      CREATE INDEX idx_products_status_expiry ON products (status, expiry_date);
      CREATE INDEX idx_products_name ON products (name COLLATE NOCASE);
      CREATE TABLE settings (
        key TEXT PRIMARY KEY NOT NULL,
        value TEXT NOT NULL
      );
    `,
  },
  {
    version: 2,
    description: 'barcode on products and barcode metadata cache',
    sql: `
      ALTER TABLE products ADD COLUMN barcode TEXT CHECK (barcode IS NULL OR barcode GLOB '[0-9]*');
      CREATE INDEX idx_products_barcode ON products (barcode) WHERE barcode IS NOT NULL;
      CREATE TABLE barcode_cache (
        barcode TEXT PRIMARY KEY NOT NULL CHECK (barcode GLOB '[0-9]*'),
        provider TEXT NOT NULL,
        name TEXT,
        brand TEXT,
        image_url TEXT,
        package_size TEXT,
        category TEXT NOT NULL DEFAULT 'other',
        category_tags TEXT NOT NULL DEFAULT '[]',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `,
  },
  {
    version: 3,
    description: 'product image URL (reuses image URLs already held in the barcode cache)',
    sql: `
      ALTER TABLE products ADD COLUMN image_url TEXT;
      UPDATE products SET image_url = (
        SELECT c.image_url FROM barcode_cache c WHERE c.barcode = products.barcode
      ) WHERE barcode IS NOT NULL;
    `,
  },
  {
    version: 4,
    description: 'manufacturing date and batch number (filled by the expiry scanner or by hand)',
    sql: `
      ALTER TABLE products ADD COLUMN manufacturing_date TEXT CHECK (manufacturing_date IS NULL OR manufacturing_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]');
      ALTER TABLE products ADD COLUMN batch_number TEXT;
    `,
  },
];

export const LATEST_VERSION = MIGRATIONS[MIGRATIONS.length - 1].version;

export async function getSchemaVersion(db: Db): Promise<number> {
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  return row?.user_version ?? 0;
}

export async function runMigrations(db: Db, migrations: Migration[] = MIGRATIONS): Promise<number> {
  const current = await getSchemaVersion(db);
  const latest = migrations[migrations.length - 1]?.version ?? 0;
  if (current > latest) {
    throw new Error(
      `Database version ${current} is newer than this app supports (${latest}). Update the app.`,
    );
  }
  for (const m of migrations.filter((x) => x.version > current)) {
    await db.withTransactionAsync(async () => {
      await db.execAsync(m.sql);
      await db.execAsync(`PRAGMA user_version = ${m.version}`);
    });
  }
  return getSchemaVersion(db);
}
