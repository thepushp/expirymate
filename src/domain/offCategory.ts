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
const MEDICINE = ['en:medicines', 'en:drugs', 'en:medicinal-products', 'en:pharmaceuticals'];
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
 * Conservative mapping from Open Food Facts category tags to an app category.
 * The most specific groups are checked first; anything unrecognised is "other".
 */
export function mapOffCategory(tags: readonly string[] | null | undefined): CategoryKey {
  const set = new Set((tags ?? []).map((t) => t.toLowerCase()));
  const hit = (list: string[]) => list.some((t) => set.has(t));
  if (hit(BABY)) return 'baby';
  if (hit(MEDICINE)) return 'medicine';
  if (hit(CLEANING)) return 'cleaning';
  if (hit(PERSONAL)) return 'personal_care';
  if (hit(FOOD)) return 'food';
  return 'other';
}
