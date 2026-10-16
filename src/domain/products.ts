import type { Product, ProductInput } from './types';

let seq = 0;
/** Unique enough for a single-user local database; also used to avoid import collisions across devices. */
export function newId(now: Date = new Date()): string {
  seq = (seq + 1) % 1_679_616;
  const rand = Math.floor(Math.random() * 2_176_782_336)
    .toString(36)
    .padStart(6, '0');
  return `p${now.getTime().toString(36)}${seq.toString(36).padStart(4, '0')}${rand}`;
}

export function buildProduct(input: ProductInput, now: Date, id: string = newId(now)): Product {
  const iso = now.toISOString();
  return { ...input, id, status: 'active', statusChangedAt: null, createdAt: iso, updatedAt: iso };
}

export function applyEdit(existing: Product, input: ProductInput, now: Date): Product {
  return { ...existing, ...input, updatedAt: now.toISOString() };
}
