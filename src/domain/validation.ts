import { normalizeBarcode } from './barcode';
import { msg, type Msg } from './messages';
import { isValidDate, daysBetween } from './dates';
import {
  CATEGORY_KEYS,
  MAX_BATCH_LENGTH,
  MAX_QUANTITY,
  MAX_REMINDER_DAYS,
  MAX_REMINDER_OFFSETS,
  type ProductInput,
} from './types';

export type FieldErrors = Partial<Record<keyof ProductInput, Msg>>;

/** Raw values as typed in the form. */
export interface ProductDraft {
  name: string;
  category: string;
  brand: string;
  barcode: string;
  imageUrl: string;
  expiryDate: string;
  purchaseDate: string;
  manufacturingDate: string;
  batchNumber: string;
  quantity: string;
  unit: string;
  lowStockThreshold: string;
  storageLocation: string;
  notes: string;
  remindersEnabled: boolean;
  reminderOffsets: number[];
}

export type ValidationResult =
  { ok: true; value: ProductInput } | { ok: false; errors: FieldErrors };

const trimOrNull = (s: string): string | null => {
  const t = s.trim();
  return t === '' ? null : t;
};

export const MAX_IMAGE_URL_LENGTH = 2000;

/** Only well-formed https URLs are kept; anything else silently becomes "no image". */
export function sanitizeImageUrl(value: string | null | undefined): string | null {
  const s = (value ?? '').trim();
  if (s === '' || s.length > MAX_IMAGE_URL_LENGTH || /\s/.test(s)) return null;
  return /^https:\/\/[^/?#]+/i.test(s) ? s : null;
}

export function parseNumber(s: string): number | null {
  const t = s.trim().replace(',', '.');
  if (t === '' || !/^\d*\.?\d+$|^\d+\.$/.test(t)) return null;
  return Number(t);
}

export function validateReminderOffsets(offsets: unknown): Msg | null {
  if (!Array.isArray(offsets)) return msg('common:validation.offsetsList');
  if (offsets.length > MAX_REMINDER_OFFSETS)
    return msg('common:validation.offsetsMax', { max: MAX_REMINDER_OFFSETS });
  const seen = new Set<number>();
  for (const o of offsets) {
    if (!Number.isInteger(o) || o < 0 || o > MAX_REMINDER_DAYS) {
      return msg('common:validation.offsetsRange', { max: MAX_REMINDER_DAYS });
    }
    if (seen.has(o)) return msg('common:validation.offsetsUnique');
    seen.add(o);
  }
  return null;
}

export function validateDraft(draft: ProductDraft): ValidationResult {
  const errors: FieldErrors = {};
  const name = draft.name.trim();
  if (!name) errors.name = msg('common:validation.nameRequired');
  else if (name.length > 100) errors.name = msg('common:validation.nameLength', { max: 100 });

  if (!CATEGORY_KEYS.includes(draft.category))
    errors.category = msg('common:validation.categoryRequired');

  if (!draft.expiryDate) errors.expiryDate = msg('common:validation.expiryRequired');
  else if (!isValidDate(draft.expiryDate)) errors.expiryDate = msg('common:validation.dateInvalid');

  const purchaseDate = trimOrNull(draft.purchaseDate);
  if (purchaseDate !== null) {
    if (!isValidDate(purchaseDate)) errors.purchaseDate = msg('common:validation.dateInvalid');
    else if (!errors.expiryDate && daysBetween(purchaseDate, draft.expiryDate) < 0) {
      errors.purchaseDate = msg('common:validation.purchaseAfterExpiry');
    }
  }

  const manufacturingDate = trimOrNull(draft.manufacturingDate);
  if (manufacturingDate !== null) {
    if (!isValidDate(manufacturingDate))
      errors.manufacturingDate = msg('common:validation.dateInvalid');
    else if (!errors.expiryDate && daysBetween(manufacturingDate, draft.expiryDate) < 0) {
      errors.manufacturingDate = msg('common:validation.manufacturingAfterExpiry');
    }
  }
  const batchNumber = trimOrNull(draft.batchNumber);
  if (batchNumber && batchNumber.length > MAX_BATCH_LENGTH)
    errors.batchNumber = msg('common:validation.batchLength', { max: MAX_BATCH_LENGTH });

  let quantity: number | null = null;
  if (draft.quantity.trim() !== '') {
    const q = parseNumber(draft.quantity);
    if (q === null) errors.quantity = msg('common:validation.quantityNumber');
    else if (q > MAX_QUANTITY) errors.quantity = msg('common:validation.quantityTooLarge');
    else quantity = Math.round(q * 1000) / 1000;
  }

  let lowStockThreshold: number | null = null;
  if (draft.lowStockThreshold.trim() !== '') {
    const t = parseNumber(draft.lowStockThreshold);
    if (t === null || t > MAX_QUANTITY)
      errors.lowStockThreshold = msg('common:validation.thresholdNumber');
    else if (quantity === null && !errors.quantity) {
      errors.lowStockThreshold = msg('common:validation.thresholdNeedsQuantity');
    } else lowStockThreshold = t;
  }

  const unit = trimOrNull(draft.unit);
  if (unit && unit.length > 20) errors.unit = msg('common:validation.unitLength', { max: 20 });
  if (unit && quantity === null && !errors.quantity)
    errors.quantity = msg('common:validation.unitNeedsQuantity');

  const brand = trimOrNull(draft.brand);
  if (brand && brand.length > 100)
    errors.brand = msg('common:validation.brandLength', { max: 100 });
  const notes = trimOrNull(draft.notes);
  if (notes && notes.length > 1000)
    errors.notes = msg('common:validation.notesLength', { max: 1000 });

  let barcode: string | null = null;
  if (draft.barcode.trim() !== '') {
    const b = normalizeBarcode(draft.barcode);
    if (b.ok) barcode = b.code;
    else errors.barcode = msg('common:validation.barcodeInvalid');
  }

  const imageUrl = sanitizeImageUrl(draft.imageUrl);

  const offsetsError = validateReminderOffsets(draft.reminderOffsets);
  if (offsetsError) errors.reminderOffsets = offsetsError;

  if (Object.keys(errors).length > 0) return { ok: false, errors };

  return {
    ok: true,
    value: {
      name,
      category: draft.category,
      brand,
      barcode,
      imageUrl,
      expiryDate: draft.expiryDate,
      purchaseDate,
      manufacturingDate,
      batchNumber,
      quantity,
      unit,
      lowStockThreshold,
      storageLocation: trimOrNull(draft.storageLocation),
      notes,
      remindersEnabled: draft.remindersEnabled,
      reminderOffsets: [...draft.reminderOffsets].sort((a, b) => b - a),
    },
  };
}
