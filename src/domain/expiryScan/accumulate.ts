import { finalizePackaging } from './parse';
import type {
  BrandCandidate,
  CodeCandidate,
  DateCandidate,
  ParsedPackaging,
  ShelfLife,
  TextCandidate,
} from './types';

/**
 * Live scanning reads many frames, and some of them are blurred. A reading that keeps coming back is probably
 * right; a reading that appears once among blurred frames is probably garbage. This module keeps the votes.
 */
export interface Accumulator {
  frames: number;
  expiry: Map<string, DateCandidate>;
  manufacturing: Map<string, DateCandidate>;
  unlabeled: Map<string, DateCandidate>;
  batch: Map<string, TextCandidate>;
  codes: Map<string, CodeCandidate>;
  names: Map<string, { value: string; votes: number }>;
  brands: Map<string, BrandCandidate>;
  shelfLife: Map<string, ShelfLife>;
}

export function createAccumulator(): Accumulator {
  return {
    frames: 0,
    expiry: new Map(),
    manufacturing: new Map(),
    unlabeled: new Map(),
    batch: new Map(),
    codes: new Map(),
    names: new Map(),
    brands: new Map(),
    shelfLife: new Map(),
  };
}

const RANK = { high: 2, verify: 1 } as const;

function voteDate(into: Map<string, DateCandidate>, c: DateCandidate): void {
  const have = into.get(c.date);
  if (!have) {
    into.set(c.date, { ...c, votes: 1 });
    return;
  }
  // Keep the better reading: one printed next to its label beats one that was only guessed from the order.
  const better =
    (have.note && !c.note) || (have.note === c.note && RANK[c.confidence] > RANK[have.confidence]);
  into.set(c.date, { ...(better ? c : have), votes: (have.votes ?? 1) + 1 });
}

/** Adds one frame's reading. Each reading counts once per frame, however many times it was printed. */
export function addFrame(acc: Accumulator, frame: ParsedPackaging): void {
  acc.frames += 1;
  frame.expiry.forEach((c) => voteDate(acc.expiry, c));
  frame.manufacturing.forEach((c) => voteDate(acc.manufacturing, c));
  frame.unlabeled.forEach((c) => voteDate(acc.unlabeled, c));
  for (const b of frame.batch) {
    const have = acc.batch.get(b.value);
    acc.batch.set(b.value, { ...b, votes: (have?.votes ?? 0) + 1 });
  }
  for (const c of frame.codes) {
    const have = acc.codes.get(c.value);
    acc.codes.set(c.value, {
      value: c.value,
      score: Math.max(c.score, have?.score ?? 0),
      votes: (have?.votes ?? 0) + 1,
    });
  }
  for (const b of frame.brands) {
    const key = b.value.trim().toLowerCase();
    const have = acc.brands.get(key);
    acc.brands.set(key, {
      value: have?.value ?? b.value,
      // A trademark mark outranks "marketed by", whichever frame showed it.
      source: have?.source === 'trademark' || b.source === 'trademark' ? 'trademark' : 'company',
      votes: (have?.votes ?? 0) + 1,
    });
  }
  if (frame.name) {
    const key = frame.name.value.trim().toLowerCase();
    const have = acc.names.get(key);
    acc.names.set(key, { value: have?.value ?? frame.name.value, votes: (have?.votes ?? 0) + 1 });
  }
  if (frame.shelfLife) {
    const key = `${frame.shelfLife.amount}-${frame.shelfLife.unit}`;
    const have = acc.shelfLife.get(key);
    acc.shelfLife.set(key, { ...frame.shelfLife, votes: (have?.votes ?? 0) + 1 });
  }
}

/** By votes, most agreed first; ties keep the order in which they were first seen. */
function ranked<T extends { votes?: number }>(items: Iterable<T>, frames: number): T[] {
  const list = [...items];
  const best = Math.max(0, ...list.map((c) => c.votes ?? 1));
  // Once something has repeated (and there are enough frames to judge), one-off readings are noise.
  const pruned = frames >= 3 && best >= 2 ? list.filter((c) => (c.votes ?? 1) >= 2) : list;
  return pruned
    .map((c, i) => ({ c, i }))
    .sort((a, b) => (b.c.votes ?? 1) - (a.c.votes ?? 1) || a.i - b.i)
    .map((x) => x.c);
}

/** Everything the frames agreed on, before expiry calculation and batch guessing. */
export function mergeFrames(acc: Accumulator): ParsedPackaging {
  const expiry = ranked(acc.expiry.values(), acc.frames);
  const manufacturing = ranked(acc.manufacturing.values(), acc.frames);
  const placed = new Set([...expiry, ...manufacturing].map((c) => c.date));
  const unlabeled = ranked(acc.unlabeled.values(), acc.frames).filter((c) => !placed.has(c.date));
  const name = ranked(acc.names.values(), acc.frames)[0];
  const brands = ranked(acc.brands.values(), acc.frames).sort(
    (a, b) => Number(b.source === 'trademark') - Number(a.source === 'trademark'),
  );
  return {
    expiry,
    manufacturing,
    unlabeled,
    batch: ranked(acc.batch.values(), acc.frames),
    codes: ranked(acc.codes.values(), acc.frames),
    name: name ? { value: name.value, confidence: 'verify', votes: name.votes } : null,
    brand: brands[0]
      ? { value: brands[0].value, confidence: 'verify', votes: brands[0].votes }
      : null,
    brands,
    shelfLife: ranked(acc.shelfLife.values(), acc.frames)[0] ?? null,
  };
}

/** The merged reading with the expiry worked out from a printed shelf life and a batch guess added. */
export function resolveFrames(acc: Accumulator): ParsedPackaging {
  return finalizePackaging(mergeFrames(acc));
}

/** True once an expiry date has been read in at least two frames: enough to stop and show the result. */
export function isStable(resolved: ParsedPackaging): boolean {
  return resolved.expiry.some((c) => (c.votes ?? 1) >= 2);
}
