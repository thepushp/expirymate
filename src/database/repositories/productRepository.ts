import type { Lifecycle, Product } from '@/domain/types';
import type { Db } from '../db';

interface Row {
  id: string;
  name: string;
  category: string;
  brand: string | null;
  barcode: string | null;
  image_url: string | null;
  expiry_date: string;
  purchase_date: string | null;
  manufacturing_date: string | null;
  batch_number: string | null;
  quantity: number | null;
  unit: string | null;
  low_stock_threshold: number | null;
  storage_location: string | null;
  notes: string | null;
  reminders_enabled: number;
  reminder_offsets: string;
  status: Lifecycle;
  status_changed_at: string | null;
  created_at: string;
  updated_at: string;
}

function parseOffsets(json: string): number[] {
  try {
    const v: unknown = JSON.parse(json);
    return Array.isArray(v) ? v.filter((n): n is number => Number.isInteger(n)) : [];
  } catch {
    return [];
  }
}

function fromRow(r: Row): Product {
  return {
    id: r.id,
    name: r.name,
    category: r.category,
    brand: r.brand,
    barcode: r.barcode,
    imageUrl: r.image_url,
    expiryDate: r.expiry_date,
    purchaseDate: r.purchase_date,
    manufacturingDate: r.manufacturing_date,
    batchNumber: r.batch_number,
    quantity: r.quantity,
    unit: r.unit,
    lowStockThreshold: r.low_stock_threshold,
    storageLocation: r.storage_location,
    notes: r.notes,
    remindersEnabled: r.reminders_enabled === 1,
    reminderOffsets: parseOffsets(r.reminder_offsets),
    status: r.status,
    statusChangedAt: r.status_changed_at,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

const COLUMNS = `id, name, category, brand, barcode, image_url, expiry_date, purchase_date, manufacturing_date, batch_number, quantity, unit, low_stock_threshold,
  storage_location, notes, reminders_enabled, reminder_offsets, status, status_changed_at, created_at, updated_at`;

function toParams(p: Product) {
  return [
    p.id,
    p.name,
    p.category,
    p.brand,
    p.barcode,
    p.imageUrl,
    p.expiryDate,
    p.purchaseDate,
    p.manufacturingDate,
    p.batchNumber,
    p.quantity,
    p.unit,
    p.lowStockThreshold,
    p.storageLocation,
    p.notes,
    p.remindersEnabled ? 1 : 0,
    JSON.stringify(p.reminderOffsets),
    p.status,
    p.statusChangedAt,
    p.createdAt,
    p.updatedAt,
  ];
}

const PLACEHOLDERS = '?, '.repeat(20) + '?';
const UPDATE_SET = COLUMNS.split(',')
  .map((c) => c.trim())
  .filter((c) => c !== 'id')
  .map((c) => `${c} = excluded.${c}`)
  .join(', ');

export class ProductRepository {
  constructor(private readonly db: Db) {}

  async insert(p: Product): Promise<void> {
    await this.db.runAsync(
      `INSERT INTO products (${COLUMNS}) VALUES (${PLACEHOLDERS})`,
      toParams(p),
    );
  }

  /** Replaces all editable data for an existing id. Returns false if the id doesn't exist. */
  async update(p: Product): Promise<boolean> {
    const exists = await this.getById(p.id);
    if (!exists) return false;
    await this.db.runAsync(
      `INSERT INTO products (${COLUMNS}) VALUES (${PLACEHOLDERS}) ON CONFLICT(id) DO UPDATE SET ${UPDATE_SET}`,
      toParams(p),
    );
    return true;
  }

  async getById(id: string): Promise<Product | null> {
    const row = await this.db.getFirstAsync<Row>(`SELECT ${COLUMNS} FROM products WHERE id = ?`, [
      id,
    ]);
    return row ? fromRow(row) : null;
  }

  async listAll(): Promise<Product[]> {
    const rows = await this.db.getAllAsync<Row>(
      `SELECT ${COLUMNS} FROM products ORDER BY expiry_date ASC, name COLLATE NOCASE ASC, id ASC`,
    );
    return rows.map(fromRow);
  }

  async findActiveByBarcode(barcode: string): Promise<Product[]> {
    const rows = await this.db.getAllAsync<Row>(
      `SELECT ${COLUMNS} FROM products WHERE barcode = ? AND status = 'active' ORDER BY expiry_date ASC`,
      [barcode],
    );
    return rows.map(fromRow);
  }

  async delete(id: string): Promise<boolean> {
    const r = await this.db.runAsync('DELETE FROM products WHERE id = ?', [id]);
    return r.changes > 0;
  }

  async setStatus(id: string, status: Lifecycle, nowIso: string): Promise<boolean> {
    const r = await this.db.runAsync(
      'UPDATE products SET status = ?, status_changed_at = ?, updated_at = ? WHERE id = ?',
      [status, status === 'active' ? null : nowIso, nowIso, id],
    );
    return r.changes > 0;
  }

  async setQuantity(id: string, quantity: number, nowIso: string): Promise<boolean> {
    const r = await this.db.runAsync(
      'UPDATE products SET quantity = ?, updated_at = ? WHERE id = ?',
      [quantity, nowIso, id],
    );
    return r.changes > 0;
  }

  /** Imports atomically. `replace` overwrites rows with the same id; otherwise they are skipped. */
  async importMany(
    products: Product[],
    replace: boolean,
  ): Promise<{ added: number; replaced: number; skipped: number }> {
    const counts = { added: 0, replaced: 0, skipped: 0 };
    await this.db.withTransactionAsync(async () => {
      for (const p of products) {
        const exists = await this.getById(p.id);
        if (!exists) {
          await this.insert(p);
          counts.added++;
        } else if (replace) {
          await this.update(p);
          counts.replaced++;
        } else counts.skipped++;
      }
    });
    return counts;
  }
}
