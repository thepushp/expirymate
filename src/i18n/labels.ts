import type { i18n as I18n } from 'i18next';

import { STORAGE_LOCATIONS, UNITS } from '@/domain/types';
import { resources } from './index';

const storageKey = (canonical: string) => canonical.toLowerCase().replace(/\s+/g, '_');
const isUnit = (v: string): v is (typeof UNITS)[number] => (UNITS as readonly string[]).includes(v);

type Group = 'units' | 'storage';

/** Finds the canonical stored value whose label (in any supported language) equals the typed text. */
function canonical(group: Group, text: string): string {
  const needle = text.trim().toLowerCase();
  if (!needle) return text;
  const keys = group === 'units' ? [...UNITS] : STORAGE_LOCATIONS.map(storageKey);
  const canon = (k: string) =>
    group === 'units' ? k : (STORAGE_LOCATIONS.find((l) => storageKey(l) === k) ?? k);
  for (const k of keys) {
    if (k.toLowerCase() === needle || canon(k).toLowerCase() === needle) return canon(k);
    for (const lng of Object.keys(resources) as (keyof typeof resources)[]) {
      const label = (resources[lng].common[group] as Record<string, string>)[k];
      if (label && label.toLowerCase() === needle) return canon(k);
    }
  }
  return text;
}

/** Units and storage places are stored in a stable canonical form and translated only for display. */
export function displayUnit(i18n: I18n, unit: string | null): string {
  if (!unit) return '';
  return isUnit(unit) ? i18n.t(`common:units.${unit}`) : unit;
}
export function displayStorage(i18n: I18n, place: string | null): string {
  if (!place) return '';
  const known = STORAGE_LOCATIONS.find((l) => l === place);
  return known ? i18n.t(`common:storage.${storageKey(known)}`) : place;
}
export const canonicalUnit = (text: string) => canonical('units', text);
export const canonicalStorage = (text: string) => canonical('storage', text);
export const storageLabelKey = storageKey;
