import { CATEGORY_KEYS, type Product } from './types';
import { validateDraft } from './validation';

export const BACKUP_APP = 'expirymate';
export const BACKUP_VERSION = 1;

export interface BackupFile {
  app: typeof BACKUP_APP;
  schemaVersion: number;
  exportedAt: string;
  products: Product[];
}

export function createBackup(products: Product[], now: Date): BackupFile {
  return {
    app: BACKUP_APP,
    schemaVersion: BACKUP_VERSION,
    exportedAt: now.toISOString(),
    products,
  };
}

export interface ParsedBackup {
  products: Product[];
  /** Human readable reasons for rows that could not be imported. */
  rejected: { index: number; reason: string }[];
}

export type ParseResult = { ok: true; value: ParsedBackup } | { ok: false; error: string };

const str = (v: unknown): string => (typeof v === 'string' ? v : v == null ? '' : String(v));
const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

function parseProduct(raw: unknown, nowIso: string): Product | string {
  if (!isRecord(raw)) return 'Not an object.';
  const id = str(raw.id).trim();
  if (!id) return 'Missing id.';
  if (id.length > 100) return 'Id is too long.';
  const status = raw.status;
  if (status !== 'active' && status !== 'consumed' && status !== 'discarded')
    return 'Unknown status.';
  const offsets = raw.reminderOffsets;
  if (!Array.isArray(offsets)) return 'Missing reminder days.';

  const result = validateDraft({
    name: str(raw.name),
    category: CATEGORY_KEYS.includes(str(raw.category)) ? str(raw.category) : 'other',
    brand: str(raw.brand),
    expiryDate: str(raw.expiryDate),
    purchaseDate: str(raw.purchaseDate),
    quantity: str(raw.quantity),
    unit: str(raw.unit),
    lowStockThreshold: str(raw.lowStockThreshold),
    storageLocation: str(raw.storageLocation),
    notes: str(raw.notes),
    remindersEnabled: raw.remindersEnabled === true,
    reminderOffsets: offsets as number[],
  });
  if (!result.ok) return Object.values(result.errors)[0] ?? 'Invalid values.';

  const ts = (v: unknown) => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? v : nowIso);
  return {
    ...result.value,
    id,
    status,
    statusChangedAt:
      status === 'active'
        ? null
        : typeof raw.statusChangedAt === 'string'
          ? raw.statusChangedAt
          : nowIso,
    createdAt: ts(raw.createdAt),
    updatedAt: ts(raw.updatedAt),
  };
}

export function parseBackup(text: string, now: Date): ParseResult {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, error: 'This file is not valid JSON. Choose an ExpiryMate backup file.' };
  }
  if (!isRecord(data) || data.app !== BACKUP_APP) {
    return { ok: false, error: 'This file is not an ExpiryMate backup.' };
  }
  if (typeof data.schemaVersion !== 'number' || data.schemaVersion > BACKUP_VERSION) {
    return {
      ok: false,
      error: 'This backup was made by a newer version of ExpiryMate. Update the app and try again.',
    };
  }
  if (!Array.isArray(data.products)) return { ok: false, error: 'The backup has no product list.' };

  const nowIso = now.toISOString();
  const products: Product[] = [];
  const rejected: ParsedBackup['rejected'] = [];
  const seen = new Set<string>();
  data.products.forEach((raw, index) => {
    const parsed = parseProduct(raw, nowIso);
    if (typeof parsed === 'string') rejected.push({ index: index + 1, reason: parsed });
    else if (seen.has(parsed.id))
      rejected.push({ index: index + 1, reason: 'Duplicate id within the file.' });
    else {
      seen.add(parsed.id);
      products.push(parsed);
    }
  });
  return { ok: true, value: { products, rejected } };
}

export interface ImportPlan {
  added: Product[];
  /** Incoming products whose id already exists on this device. */
  duplicates: Product[];
}

export function planImport(existingIds: ReadonlySet<string>, incoming: Product[]): ImportPlan {
  return {
    added: incoming.filter((p) => !existingIds.has(p.id)),
    duplicates: incoming.filter((p) => existingIds.has(p.id)),
  };
}

const CSV_COLUMNS = [
  'id',
  'name',
  'category',
  'brand',
  'expiry_date',
  'purchase_date',
  'quantity',
  'unit',
  'storage_location',
  'status',
  'reminders_enabled',
  'reminder_days_before',
  'notes',
  'created_at',
  'updated_at',
] as const;

/** Text cells starting with a formula character are prefixed so spreadsheets don't execute them. */
export function csvCell(value: string | number | boolean | null, isText = false): string {
  if (value === null) return '';
  let s = String(value);
  if (isText && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(products: Product[]): string {
  const rows = products.map((p) =>
    [
      csvCell(p.id),
      csvCell(p.name, true),
      csvCell(p.category),
      csvCell(p.brand, true),
      csvCell(p.expiryDate),
      csvCell(p.purchaseDate),
      csvCell(p.quantity),
      csvCell(p.unit, true),
      csvCell(p.storageLocation, true),
      csvCell(p.status),
      csvCell(p.remindersEnabled),
      csvCell(p.reminderOffsets.join(' ')),
      csvCell(p.notes, true),
      csvCell(p.createdAt),
      csvCell(p.updatedAt),
    ].join(','),
  );
  return [CSV_COLUMNS.join(','), ...rows].join('\r\n') + '\r\n';
}
