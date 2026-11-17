import { msg, type Msg } from './messages';
import { CATEGORY_KEYS, type Product } from './types';
import { validateDraft } from './validation';

export const BACKUP_APP = 'expirymate';
/** 2 added manufacturingDate and batchNumber. Version 1 files still import (both fields empty). */
export const BACKUP_VERSION = 2;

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
  rejected: { index: number; reason: Msg }[];
}

export type ParseResult = { ok: true; value: ParsedBackup } | { ok: false; error: Msg };

const str = (v: unknown): string => (typeof v === 'string' ? v : v == null ? '' : String(v));
const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

function parseProduct(raw: unknown, nowIso: string): Product | Msg {
  if (!isRecord(raw)) return msg('settings:import.reject.notObject');
  const id = str(raw.id).trim();
  if (!id) return msg('settings:import.reject.missingId');
  if (id.length > 100) return msg('settings:import.reject.idTooLong');
  const status = raw.status;
  if (status !== 'active' && status !== 'consumed' && status !== 'discarded')
    return msg('settings:import.reject.unknownStatus');
  const offsets = raw.reminderOffsets;
  if (!Array.isArray(offsets)) return msg('settings:import.reject.missingOffsets');

  const result = validateDraft({
    name: str(raw.name),
    category: CATEGORY_KEYS.includes(str(raw.category)) ? str(raw.category) : 'other',
    brand: str(raw.brand),
    barcode: str(raw.barcode),
    imageUrl: str(raw.imageUrl),
    expiryDate: str(raw.expiryDate),
    purchaseDate: str(raw.purchaseDate),
    manufacturingDate: str(raw.manufacturingDate),
    batchNumber: str(raw.batchNumber),
    quantity: str(raw.quantity),
    unit: str(raw.unit),
    lowStockThreshold: str(raw.lowStockThreshold),
    storageLocation: str(raw.storageLocation),
    notes: str(raw.notes),
    remindersEnabled: raw.remindersEnabled === true,
    reminderOffsets: offsets as number[],
  });
  if (!result.ok) return Object.values(result.errors)[0] ?? msg('settings:import.reject.invalid');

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
    return { ok: false, error: msg('settings:import.error.notJson') };
  }
  if (!isRecord(data) || data.app !== BACKUP_APP) {
    return { ok: false, error: msg('settings:import.error.notBackup') };
  }
  if (typeof data.schemaVersion !== 'number' || data.schemaVersion > BACKUP_VERSION) {
    return {
      ok: false,
      error: msg('settings:import.error.newer'),
    };
  }
  if (!Array.isArray(data.products))
    return { ok: false, error: msg('settings:import.error.noList') };

  const nowIso = now.toISOString();
  const products: Product[] = [];
  const rejected: ParsedBackup['rejected'] = [];
  const seen = new Set<string>();
  data.products.forEach((raw, index) => {
    const parsed = parseProduct(raw, nowIso);
    if ('key' in parsed) rejected.push({ index: index + 1, reason: parsed });
    else if (seen.has(parsed.id))
      rejected.push({ index: index + 1, reason: msg('settings:import.reject.duplicateId') });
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
  'barcode',
  'expiry_date',
  'purchase_date',
  'manufacturing_date',
  'batch_number',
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
      csvCell(p.barcode),
      csvCell(p.expiryDate),
      csvCell(p.purchaseDate),
      csvCell(p.manufacturingDate),
      csvCell(p.batchNumber, true),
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
