import type { CategoryKey } from '@/domain/types';
import type { ProductMetadata } from '@/services/lookup/types';
import type { Db } from '../db';

interface Row {
  barcode: string;
  provider: string;
  name: string | null;
  brand: string | null;
  image_url: string | null;
  package_size: string | null;
  category: string;
  category_tags: string;
  created_at: string;
  updated_at: string;
}

export interface CachedProduct {
  product: ProductMetadata;
  updatedAt: string;
}

function parseTags(json: string): string[] {
  try {
    const v: unknown = JSON.parse(json);
    return Array.isArray(v) ? v.filter((t): t is string => typeof t === 'string') : [];
  } catch {
    return [];
  }
}

/** Product metadata cache. Separate from household inventory: one barcode row, many batches elsewhere. */
export class BarcodeCacheRepository {
  constructor(private readonly db: Db) {}

  async get(barcode: string): Promise<CachedProduct | null> {
    const r = await this.db.getFirstAsync<Row>('SELECT * FROM barcode_cache WHERE barcode = ?', [
      barcode,
    ]);
    if (!r) return null;
    return {
      updatedAt: r.updated_at,
      product: {
        barcode: r.barcode,
        provider: r.provider,
        name: r.name,
        brand: r.brand,
        imageUrl: r.image_url,
        packageSize: r.package_size,
        category: r.category as CategoryKey,
        categoryTags: parseTags(r.category_tags),
      },
    };
  }

  async upsert(p: ProductMetadata, nowIso: string): Promise<void> {
    await this.db.runAsync(
      `INSERT INTO barcode_cache (barcode, provider, name, brand, image_url, package_size, category, category_tags, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(barcode) DO UPDATE SET provider = excluded.provider, name = excluded.name, brand = excluded.brand,
         image_url = excluded.image_url, package_size = excluded.package_size, category = excluded.category,
         category_tags = excluded.category_tags, updated_at = excluded.updated_at`,
      [
        p.barcode,
        p.provider,
        p.name,
        p.brand,
        p.imageUrl,
        p.packageSize,
        p.category,
        JSON.stringify(p.categoryTags),
        nowIso,
        nowIso,
      ],
    );
  }

  async delete(barcode: string): Promise<void> {
    await this.db.runAsync('DELETE FROM barcode_cache WHERE barcode = ?', [barcode]);
  }
}
