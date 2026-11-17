import type { Product } from '@/domain/types';

export const NOW = new Date(2026, 9, 16, 10, 0, 0); // 16 Oct 2026, 10:00 local
export const TODAY = '2026-10-16';

let counter = 0;
export function makeProduct(overrides: Partial<Product> = {}): Product {
  counter += 1;
  return {
    id: `p${counter}`,
    name: `Product ${counter}`,
    category: 'food',
    brand: null,
    barcode: null,
    imageUrl: null,
    expiryDate: '2026-11-30',
    purchaseDate: null,
    manufacturingDate: null,
    batchNumber: null,
    quantity: null,
    unit: null,
    lowStockThreshold: null,
    storageLocation: null,
    notes: null,
    remindersEnabled: true,
    reminderOffsets: [7, 3, 0],
    status: 'active',
    statusChangedAt: null,
    createdAt: '2026-10-01T08:00:00.000Z',
    updatedAt: '2026-10-01T08:00:00.000Z',
    ...overrides,
  };
}
