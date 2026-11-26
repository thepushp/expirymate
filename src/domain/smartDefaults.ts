import type { Product } from './types';
import { parseNumber, type ProductDraft } from './validation';

/**
 * Smart defaults: learns what a user usually enters for a product from the batches they already tracked.
 * Pure and deterministic: no storage, no network, no randomness.
 */

/** How many of the most recent batches of a product teach its defaults. */
export const SUGGESTION_WINDOW = 5;
export const MIN_QUERY_LENGTH = 2;
const DEFAULT_LIMIT = 5;

export interface DefaultsProfile {
  /** Normalized effective name; the identity of a "known product". */
  key: string;
  /** Display name, e.g. "Amul Milk" (the brand is prepended only when the name lacks it). */
  label: string;
  /** Name of the most recent batch: what selecting the suggestion writes into the Name field. */
  name: string;
  brand: string | null;
  category: string;
  storageLocation: string | null;
  quantity: number | null;
  unit: string | null;
  /** Null whenever `quantity` is null. */
  lowStockThreshold: number | null;
  remindersEnabled: boolean;
  reminderOffsets: number[];
  /** Distinct barcodes over all batches, most recent first. */
  barcodes: string[];
  /** The barcode, only when every batch agrees on one. */
  barcode: string | null;
  /** Newest picture of that single barcode; null when the barcode is not unique. */
  imageUrl: string | null;
  batchCount: number;
  /** Latest `createdAt` of any batch. */
  lastUsed: string;
}

/** Lowercase, Latin accents removed, punctuation dropped, spaces collapsed. Other scripts are left intact. */
export function normalizeText(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
    .trim();
}

const present = (s: string | null | undefined): s is string => !!s && s.trim() !== '';

/** "Brand Name", unless the name already contains the brand. */
function effectiveName(name: string, brand: string | null): string {
  const n = normalizeText(name);
  const b = brand ? normalizeText(brand) : '';
  if (b === '' || ` ${n} `.includes(` ${b} `)) return name.trim();
  return `${brand!.trim()} ${name.trim()}`;
}

/** Identity of "the same product": normalized brand + name. Shared with duplicate detection. */
export function productKey(name: string, brand: string | null): string {
  return normalizeText(effectiveName(name, brand));
}

/** Most frequent value; ties go to the one seen first (the input is ordered newest first). */
function mode<T>(items: readonly T[], keyOf: (item: T) => string): T | null {
  const counts = new Map<string, { item: T; n: number }>();
  for (const item of items) {
    const k = keyOf(item);
    const entry = counts.get(k);
    if (entry) entry.n += 1;
    else counts.set(k, { item, n: 1 });
  }
  let best: { item: T; n: number } | null = null;
  for (const entry of counts.values()) if (!best || entry.n > best.n) best = entry;
  return best ? best.item : null;
}

function newestFirst(a: Product, b: Product): number {
  if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? 1 : -1;
  return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
}

function toProfile(key: string, batches: Product[]): DefaultsProfile {
  const sorted = [...batches].sort(newestFirst);
  const newest = sorted[0];
  const window = sorted.slice(0, SUGGESTION_WINDOW);

  const quantityBatch = mode(
    window.filter((p) => p.quantity !== null),
    (p) => `${p.quantity}|${p.unit ?? ''}`,
  );
  const lowStock = quantityBatch
    ? mode(
        window.filter((p) => p.quantity !== null && p.lowStockThreshold !== null),
        (p) => String(p.lowStockThreshold),
      )
    : null;
  const reminders = mode(
    window,
    (p) => `${p.remindersEnabled}|${JSON.stringify(p.reminderOffsets)}`,
  )!;
  const barcodes = [...new Set(sorted.map((p) => p.barcode).filter(present))];
  const single = barcodes.length === 1 ? barcodes[0] : null;

  return {
    key,
    label: effectiveName(newest.name, newest.brand),
    name: newest.name,
    brand:
      mode(
        window.filter((p) => present(p.brand)),
        (p) => p.brand!.trim(),
      )?.brand?.trim() ?? null,
    category: mode(window, (p) => p.category)!.category,
    storageLocation:
      mode(
        window.filter((p) => present(p.storageLocation)),
        (p) => p.storageLocation!,
      )?.storageLocation ?? null,
    quantity: quantityBatch?.quantity ?? null,
    unit: quantityBatch?.unit ?? null,
    lowStockThreshold: lowStock?.lowStockThreshold ?? null,
    remindersEnabled: reminders.remindersEnabled,
    reminderOffsets: [...reminders.reminderOffsets],
    barcodes,
    barcode: single,
    imageUrl: single
      ? (sorted.find((p) => p.barcode === single && present(p.imageUrl))?.imageUrl ?? null)
      : null,
    batchCount: sorted.length,
    lastUsed: newest.createdAt,
  };
}

/** Groups every batch (active, consumed or discarded) into the products the user knows. */
export function buildProfiles(products: readonly Product[]): DefaultsProfile[] {
  const groups = new Map<string, Product[]>();
  for (const p of products) {
    const key = productKey(p.name, p.brand);
    if (key === '') continue;
    const group = groups.get(key);
    if (group) group.push(p);
    else groups.set(key, [p]);
  }
  return [...groups].map(([key, batches]) => toProfile(key, batches));
}

/** Every query word must be the start of a word in the product's brand + name. */
export function searchProfiles(
  profiles: readonly DefaultsProfile[],
  query: string,
  limit: number = DEFAULT_LIMIT,
): DefaultsProfile[] {
  const q = normalizeText(query);
  if ([...q].length < MIN_QUERY_LENGTH) return [];
  const words = q.split(' ');
  const rank = (p: DefaultsProfile) => (p.key === q ? 0 : p.key.startsWith(q) ? 1 : 2);
  return profiles
    .filter((p) => {
      const tokens = p.key.split(' ');
      return words.every((w) => tokens.some((t) => t.startsWith(w)));
    })
    .sort(
      (a, b) =>
        rank(a) - rank(b) ||
        b.batchCount - a.batchCount ||
        (a.lastUsed < b.lastUsed ? 1 : a.lastUsed > b.lastUsed ? -1 : 0) ||
        a.label.localeCompare(b.label),
    )
    .slice(0, limit);
}

/** The known product that owns this barcode; if several do, the most recently used. */
export function findProfileByBarcode(
  profiles: readonly DefaultsProfile[],
  barcode: string,
): DefaultsProfile | null {
  let best: DefaultsProfile | null = null;
  for (const p of profiles) {
    if (!p.barcodes.includes(barcode)) continue;
    if (!best || p.lastUsed > best.lastUsed) best = p;
  }
  return best;
}

export type DefaultField =
  'brand' | 'category' | 'quantity' | 'storageLocation' | 'lowStockThreshold' | 'reminders';

const FIELD_ORDER: readonly DefaultField[] = [
  'category',
  'brand',
  'quantity',
  'lowStockThreshold',
  'storageLocation',
  'reminders',
];

export interface ApplyPlan {
  /** Draft fields that are empty (or were filled by an earlier suggestion) and can simply be set. */
  fill: DefaultField[];
  /** Draft fields the user typed that differ from the profile; only replaced after they confirm. */
  conflicts: DefaultField[];
}

export interface ApplyOptions {
  /** Settings default; reminders still equal to this (and enabled) count as untouched. */
  defaultReminderOffsets: number[];
}

/** The draft values a profile proposes for one field. Dates, batch and notes are never proposed. */
export function valuesFor(field: DefaultField, p: DefaultsProfile): Partial<ProductDraft> {
  switch (field) {
    case 'brand':
      return { brand: p.brand ?? '' };
    case 'category':
      return { category: p.category };
    case 'quantity':
      return { quantity: p.quantity === null ? '' : String(p.quantity), unit: p.unit ?? '' };
    case 'storageLocation':
      return { storageLocation: p.storageLocation ?? '' };
    case 'lowStockThreshold':
      return {
        lowStockThreshold: p.lowStockThreshold === null ? '' : String(p.lowStockThreshold),
      };
    case 'reminders':
      return { remindersEnabled: p.remindersEnabled, reminderOffsets: [...p.reminderOffsets] };
  }
}

const sameList = (a: readonly number[], b: readonly number[]) =>
  a.length === b.length && a.every((n, i) => n === b[i]);

/** Sorts each field the profile knows into "just fill it" or "the user typed something else". */
export function planApply(
  draft: ProductDraft,
  profile: DefaultsProfile,
  opts: ApplyOptions,
): ApplyPlan {
  const fill: DefaultField[] = [];
  const conflicts: DefaultField[] = [];
  const sameText = (a: string, b: string | null) => normalizeText(a) === normalizeText(b ?? '');

  for (const field of FIELD_ORDER) {
    let known: boolean;
    let typed: boolean;
    let same: boolean;
    switch (field) {
      case 'brand':
        known = profile.brand !== null;
        typed = draft.brand.trim() !== '';
        same = sameText(draft.brand, profile.brand);
        break;
      case 'category':
        known = true;
        typed = draft.category !== '';
        same = draft.category === profile.category;
        break;
      case 'quantity':
        known = profile.quantity !== null;
        typed = draft.quantity.trim() !== '' || draft.unit.trim() !== '';
        same =
          parseNumber(draft.quantity) === profile.quantity && sameText(draft.unit, profile.unit);
        break;
      case 'storageLocation':
        known = profile.storageLocation !== null;
        typed = draft.storageLocation.trim() !== '';
        same = sameText(draft.storageLocation, profile.storageLocation);
        break;
      case 'lowStockThreshold':
        known = profile.lowStockThreshold !== null;
        typed = draft.lowStockThreshold.trim() !== '';
        same = parseNumber(draft.lowStockThreshold) === profile.lowStockThreshold;
        break;
      case 'reminders':
        known = true;
        typed = !(
          draft.remindersEnabled && sameList(draft.reminderOffsets, opts.defaultReminderOffsets)
        );
        same =
          draft.remindersEnabled === profile.remindersEnabled &&
          sameList(draft.reminderOffsets, profile.reminderOffsets);
        break;
    }
    if (!known || same) continue;
    if (!typed) fill.push(field);
    else conflicts.push(field);
  }
  return { fill, conflicts };
}
