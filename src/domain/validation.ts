import { isValidDate, daysBetween } from './dates';
import {
  CATEGORY_KEYS,
  MAX_QUANTITY,
  MAX_REMINDER_DAYS,
  MAX_REMINDER_OFFSETS,
  type ProductInput,
} from './types';

export type FieldErrors = Partial<Record<keyof ProductInput, string>>;

/** Raw values as typed in the form. */
export interface ProductDraft {
  name: string;
  category: string;
  brand: string;
  expiryDate: string;
  purchaseDate: string;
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

export function parseNumber(s: string): number | null {
  const t = s.trim().replace(',', '.');
  if (t === '' || !/^\d*\.?\d+$|^\d+\.$/.test(t)) return null;
  return Number(t);
}

export function validateReminderOffsets(offsets: unknown): string | null {
  if (!Array.isArray(offsets)) return 'Reminder days must be a list of numbers.';
  if (offsets.length > MAX_REMINDER_OFFSETS)
    return `Choose at most ${MAX_REMINDER_OFFSETS} reminders.`;
  const seen = new Set<number>();
  for (const o of offsets) {
    if (!Number.isInteger(o) || o < 0 || o > MAX_REMINDER_DAYS) {
      return `Reminder days must be whole numbers from 0 to ${MAX_REMINDER_DAYS}.`;
    }
    if (seen.has(o)) return 'Each reminder day can only be used once.';
    seen.add(o);
  }
  return null;
}

export function validateDraft(draft: ProductDraft): ValidationResult {
  const errors: FieldErrors = {};
  const name = draft.name.trim();
  if (!name) errors.name = 'Enter a product name.';
  else if (name.length > 100) errors.name = 'Name must be 100 characters or fewer.';

  if (!CATEGORY_KEYS.includes(draft.category)) errors.category = 'Choose a category.';

  if (!draft.expiryDate)
    errors.expiryDate = 'Choose an expiry date. It is required in this version.';
  else if (!isValidDate(draft.expiryDate)) errors.expiryDate = 'That is not a valid date.';

  const purchaseDate = trimOrNull(draft.purchaseDate);
  if (purchaseDate !== null) {
    if (!isValidDate(purchaseDate)) errors.purchaseDate = 'That is not a valid date.';
    else if (!errors.expiryDate && daysBetween(purchaseDate, draft.expiryDate) < 0) {
      errors.purchaseDate = 'Purchase date cannot be after the expiry date.';
    }
  }

  let quantity: number | null = null;
  if (draft.quantity.trim() !== '') {
    const q = parseNumber(draft.quantity);
    if (q === null) errors.quantity = 'Enter a number, for example 2 or 0.5.';
    else if (q > MAX_QUANTITY) errors.quantity = 'That quantity is too large.';
    else quantity = Math.round(q * 1000) / 1000;
  }

  let lowStockThreshold: number | null = null;
  if (draft.lowStockThreshold.trim() !== '') {
    const t = parseNumber(draft.lowStockThreshold);
    if (t === null || t > MAX_QUANTITY) errors.lowStockThreshold = 'Enter a number, for example 1.';
    else if (quantity === null && !errors.quantity) {
      errors.lowStockThreshold = 'Enter a quantity first to use low-stock alerts.';
    } else lowStockThreshold = t;
  }

  const unit = trimOrNull(draft.unit);
  if (unit && unit.length > 20) errors.unit = 'Unit must be 20 characters or fewer.';
  if (unit && quantity === null && !errors.quantity)
    errors.quantity = 'Enter a quantity for this unit.';

  const brand = trimOrNull(draft.brand);
  if (brand && brand.length > 100) errors.brand = 'Brand must be 100 characters or fewer.';
  const notes = trimOrNull(draft.notes);
  if (notes && notes.length > 1000) errors.notes = 'Notes must be 1000 characters or fewer.';

  const offsetsError = validateReminderOffsets(draft.reminderOffsets);
  if (offsetsError) errors.reminderOffsets = offsetsError;

  if (Object.keys(errors).length > 0) return { ok: false, errors };

  return {
    ok: true,
    value: {
      name,
      category: draft.category,
      brand,
      expiryDate: draft.expiryDate,
      purchaseDate,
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
