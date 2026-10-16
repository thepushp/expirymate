import type { CategoryKey } from './types';

const BABY = [
  'en:baby-foods',
  'en:infant-formulas',
  'en:baby-milks',
  'en:baby-cereals',
  'en:foods-for-infants-and-young-children',
  'en:baby-products',
];
const CLEANING = [
  'en:cleaning-products',
  'en:household-cleaning-products',
  'en:detergents',
  'en:dishwashing-products',
];
const PERSONAL = [
  'en:cosmetics',
  'en:personal-care',
  'en:body-care',
  'en:hair-care',
  'en:toothpastes',
  'en:soaps',
];
const PET_FOOD = [
  'en:pet-foods',
  'en:dog-foods',
  'en:cat-foods',
  'en:foods-for-dogs',
  'en:foods-for-cats',
  'en:animal-feeds',
  'en:pet-food',
  'en:dog-food',
  'en:cat-food',
];
const FOOD = [
  'en:foods',
  'en:beverages',
  'en:snacks',
  'en:dairies',
  'en:breakfasts',
  'en:spreads',
  'en:meats',
  'en:fruits-and-vegetables-based-foods',
  'en:plant-based-foods',
  'en:cereals-and-potatoes',
  'en:groceries',
  'en:meals',
  'en:frozen-foods',
  'en:canned-foods',
  'en:sauces',
  'en:condiments',
  'en:seafood',
  'en:fish-and-seafood',
  'en:desserts',
  'en:biscuits-and-cakes',
  'en:sweet-snacks',
  'en:salty-snacks',
  'en:confectioneries',
  'en:chocolates',
  'en:breads',
  'en:pastas',
  'en:rices',
  'en:oils-and-fats',
  'en:spices',
  'en:teas',
  'en:coffees',
  'en:fruit-juices',
  'en:waters',
  'en:sodas',
  'en:eggs',
  'en:cheeses',
  'en:yogurts',
  'en:milks',
];

/**
 * Conservative mapping from Open Food Facts category tags (and its coarse `product_type`) to an app category.
 * The most specific groups are checked first; anything unrecognised is "other". Never returns "medicine":
 * a barcode lookup must not decide that a product is a medicine.
 */
export function mapOffCategory(
  tags: readonly string[] | null | undefined,
  productType?: string | null,
): CategoryKey {
  const set = new Set((tags ?? []).map((t) => t.toLowerCase()));
  const hit = (list: string[]) => list.some((t) => set.has(t));
  if (hit(BABY)) return 'baby';
  if (hit(PET_FOOD)) return 'pet_food';
  if (hit(CLEANING)) return 'cleaning';
  if (hit(PERSONAL)) return 'personal_care';
  if (hit(FOOD)) return 'food';
  switch (productType) {
    case 'petfood':
      return 'pet_food';
    case 'beauty':
      return 'personal_care';
    case 'food':
      return 'food';
    default:
      return 'other';
  }
}
