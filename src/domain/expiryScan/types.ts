import type { DateString } from '../types';

export type Confidence = 'high' | 'verify' | 'none';

/** One line of recognised text. `top`/`height` are image pixels, when the OCR engine supplies them. */
export interface OcrLine {
  text: string;
  top?: number;
  height?: number;
}

export interface DateCandidate {
  date: DateString;
  confidence: Exclude<Confidence, 'none'>;
  /** The text as printed, for showing the user where the value came from. */
  raw: string;
  /** Printed as month/year only. `date` is the last day of that month unless the label was a manufacturing label. */
  monthOnly: boolean;
  /** Day and month could be swapped, or the digits were guessed. */
  ambiguous: boolean;
}

export interface TextCandidate {
  value: string;
  confidence: Exclude<Confidence, 'none'>;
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
}
