import type { DateString } from '../types';

export type Confidence = 'high' | 'verify' | 'none';

/** One line of recognised text. `top`/`height` are image pixels, when the OCR engine supplies them. */
export interface OcrLine {
  text: string;
  top?: number;
  height?: number;
}

export type ShelfLifeUnit = 'days' | 'weeks' | 'months' | 'years';

/** "Best before 12 months" as printed on the pack. */
export interface ShelfLife {
  amount: number;
  unit: ShelfLifeUnit;
  /** In how many scanned frames this phrase appeared (live scanning). */
  votes?: number;
}

/** Why a date was suggested without being printed next to its own label. */
export type DateNote = 'order' | 'shelfLife';

export interface DateCandidate {
  date: DateString;
  confidence: Exclude<Confidence, 'none'>;
  /** The text as printed, for showing the user where the value came from. */
  raw: string;
  /** Printed as month/year only. `date` is the last day of that month unless the label was a manufacturing label. */
  monthOnly: boolean;
  /** Day and month could be swapped, or the digits were guessed. */
  ambiguous: boolean;
  /** Set when the date was worked out rather than read next to its label. Always `verify` confidence. */
  note?: DateNote;
  /** The printed shelf life used when `note` is `shelfLife`. */
  shelfLife?: ShelfLife;
  /** Reading position (line, then column); only used to tell which of two unlabelled dates comes first. */
  order?: number;
  /** Set when the date is a short or noisy shape that only counts as part of an unlabelled pair. */
  weak?: boolean;
  /** In how many scanned frames this reading appeared (live scanning). */
  votes?: number;
}

export interface TextCandidate {
  value: string;
  confidence: Exclude<Confidence, 'none'>;
  /** In how many scanned frames this reading appeared (live scanning). */
  votes?: number;
}

/** A code-like word (letters + digits) found without a LOT/BATCH label. A guess at the batch number. */
export interface CodeCandidate {
  value: string;
  /** Higher when the code sits next to a date, where batch codes are usually printed. */
  score: number;
  votes?: number;
}

/** A brand or company name found on the pack. A trademark mark beats a "marketed by" line. */
export interface BrandCandidate {
  value: string;
  source: 'trademark' | 'company';
  votes?: number;
}

export interface ParsedPackaging {
  /** Every date printed next to an expiry / best-before / use-by label, in reading order. Never auto-picked. */
  expiry: DateCandidate[];
  manufacturing: DateCandidate[];
  /** Dates with no recognisable label. The user may assign these by hand; the parser never does. */
  unlabeled: DateCandidate[];
  batch: TextCandidate[];
  name: TextCandidate | null;
  brand: TextCandidate | null;
  /** Every brand/company reading in this text, best first. `brand` is the first of these. */
  brands: BrandCandidate[];
  /** "Best before N months" as printed, when found. Only used to calculate an expiry from a manufacturing date. */
  shelfLife: ShelfLife | null;
  /** Unlabelled code-like words; the best one becomes the batch guess if no labelled batch exists. */
  codes: CodeCandidate[];
}
