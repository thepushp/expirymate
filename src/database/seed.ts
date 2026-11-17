import { addDays } from '@/domain/dates';
import { buildProduct } from '@/domain/products';
import type { DateString, Product, ProductInput } from '@/domain/types';

/** Development-only sample data, dated relative to `today` so every status is represented. */
export function sampleProducts(today: DateString, now: Date): Product[] {
  const base = {
    brand: null,
    barcode: null,
    imageUrl: null,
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
  };
  const items: (Partial<ProductInput> & Pick<ProductInput, 'name' | 'category' | 'expiryDate'>)[] =
    [
      {
        name: 'Whole milk',
        category: 'food',
        expiryDate: addDays(today, 2),
        quantity: 1,
        unit: 'l',
        storageLocation: 'Refrigerator',
        brand: 'Farm Fresh',
      },
      {
        name: 'Whole milk',
        category: 'food',
        expiryDate: addDays(today, 9),
        quantity: 2,
        unit: 'l',
        storageLocation: 'Refrigerator',
        brand: 'Farm Fresh',
      },
      {
        name: 'Yogurt',
        category: 'food',
        expiryDate: addDays(today, -3),
        quantity: 4,
        unit: 'pieces',
        storageLocation: 'Refrigerator',
      },
      {
        name: 'Paracetamol',
        category: 'medicine',
        expiryDate: addDays(today, 120),
        quantity: 10,
        unit: 'tablets',
        storageLocation: 'Medicine box',
        lowStockThreshold: 4,
      },
      {
        name: 'Cough syrup',
        category: 'medicine',
        expiryDate: addDays(today, 0),
        quantity: 1,
        unit: 'bottles',
        storageLocation: 'Medicine box',
      },
      {
        name: 'Sunscreen SPF 50',
        category: 'personal_care',
        expiryDate: addDays(today, 45),
        storageLocation: 'Bathroom',
      },
      {
        name: 'Dish soap',
        category: 'cleaning',
        expiryDate: addDays(today, 300),
        quantity: 1,
        unit: 'bottles',
      },
      {
        name: 'Baby formula',
        category: 'baby',
        expiryDate: addDays(today, 6),
        quantity: 1,
        unit: 'packets',
        storageLocation: 'Kitchen cabinet',
      },
      {
        name: 'Basmati rice',
        category: 'food',
        expiryDate: addDays(today, 200),
        quantity: 5,
        unit: 'kg',
        storageLocation: 'Pantry',
      },
    ];
  return items.map((i) => buildProduct({ ...base, ...i }, now));
}
