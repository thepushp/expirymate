export const CATEGORIES = [
  { key: 'food', label: 'Groceries & food', icon: 'nutrition-outline' },
  { key: 'medicine', label: 'Medicines', icon: 'medkit-outline' },
  { key: 'personal_care', label: 'Personal care & cosmetics', icon: 'sparkles-outline' },
  { key: 'cleaning', label: 'Household cleaning', icon: 'water-outline' },
  { key: 'pet_food', label: 'Pet food', icon: 'paw-outline' },
  { key: 'baby', label: 'Baby products', icon: 'happy-outline' },
  { key: 'other', label: 'Other', icon: 'cube-outline' },
] as const;

export type CategoryKey = (typeof CATEGORIES)[number]['key'];
export const CATEGORY_KEYS: readonly string[] = CATEGORIES.map((c) => c.key);

export function categoryLabel(key: string): string {
  return CATEGORIES.find((c) => c.key === key)?.label ?? 'Other';
}

export const UNITS = [
  'pieces',
  'packets',
  'bottles',
  'boxes',
  'tablets',
  'g',
  'kg',
  'ml',
  'l',
] as const;

export const STORAGE_LOCATIONS = [
  'Refrigerator',
  'Freezer',
  'Kitchen cabinet',
  'Pantry',
  'Medicine box',
  'Bathroom',
  'Other',
] as const;

export type Lifecycle = 'active' | 'consumed' | 'discarded';

/** Calendar date, `YYYY-MM-DD`, no timezone. */
export type DateString = string;

export interface Product {
  id: string;
  name: string;
  category: string;
  brand: string | null;
  /** Canonical GTIN (see domain/barcode.ts). Identifies the packaged product, not an individual batch. */
  barcode: string | null;
  /** https URL of a provider-supplied picture. The image itself is never stored. */
  imageUrl: string | null;
  expiryDate: DateString;
  purchaseDate: DateString | null;
  /** Printed manufacturing / packed-on date. Never used to calculate the expiry date. */
  manufacturingDate: DateString | null;
  /** Printed batch or lot number. */
  batchNumber: string | null;
  quantity: number | null;
  unit: string | null;
  lowStockThreshold: number | null;
  storageLocation: string | null;
  notes: string | null;
  remindersEnabled: boolean;
  /** Days before expiry (0 = on the expiry date). */
  reminderOffsets: number[];
  status: Lifecycle;
  statusChangedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Fields a user edits; everything else is system managed. */
export type ProductInput = Pick<
  Product,
  | 'name'
  | 'category'
  | 'brand'
  | 'barcode'
  | 'imageUrl'
  | 'expiryDate'
  | 'purchaseDate'
  | 'manufacturingDate'
  | 'batchNumber'
  | 'quantity'
  | 'unit'
  | 'lowStockThreshold'
  | 'storageLocation'
  | 'notes'
  | 'remindersEnabled'
  | 'reminderOffsets'
>;

export type ThemePreference = 'system' | 'light' | 'dark';

export const SUPPORTED_LANGUAGES = ['en', 'hi'] as const;
export type Language = (typeof SUPPORTED_LANGUAGES)[number];

export interface Settings {
  notificationsEnabled: boolean;
  defaultReminderOffsets: number[];
  warningDays: number;
  reminderHour: number;
  reminderMinute: number;
  overdueRepeat: boolean;
  lowStockThreshold: number;
  theme: ThemePreference;
  /** null = follow the device language until the user chooses one. */
  language: Language | null;
}

export const DEFAULT_SETTINGS: Settings = {
  notificationsEnabled: true,
  defaultReminderOffsets: [7, 3, 0],
  warningDays: 7,
  reminderHour: 9,
  reminderMinute: 0,
  overdueRepeat: false,
  lowStockThreshold: 1,
  theme: 'system',
  language: null,
};

export const MAX_REMINDER_OFFSETS = 5;
export const MAX_REMINDER_DAYS = 365;
export const OVERDUE_REPEAT_INTERVAL_DAYS = 3;
export const OVERDUE_REPEAT_MAX = 2;
export const MAX_BATCH_LENGTH = 50;
export const MAX_QUANTITY = 1_000_000;
