import { daysBetween, parseDate } from '@/domain/dates';
import type { Confidence, DateCandidate, ParsedPackaging } from '@/domain/expiryScan/types';
import { firstDayOf } from '@/domain/expiryScan/dates';
import type { ProductMetadata } from '@/services/lookup/types';

/** What the review screen hands back to the Add Product form. Empty string = not provided. */
export interface ScanDetails {
  name: string;
  brand: string;
  expiryDate: string;
  manufacturingDate: string;
  batchNumber: string;
}

/** Everything the scanner hands back to the Add Product form. */
export interface ScanResult {
  /** Name, brand, dates and batch the user verified. Empty strings mean "not provided". */
  details: ScanDetails;
  /** Canonical barcode when one was read or typed; set even if the product lookup failed. */
  barcode: string | null;
  /** Provider metadata when the lookup found the product (used for category and picture). */
  product: ProductMetadata | null;
}

/** Why a pre-filled date is only a suggestion, shown under the field. */
export type ReviewNote =
  | { kind: 'order' }
  | { kind: 'shelfLife'; amount: number; unit: 'days' | 'weeks' | 'months' | 'years' };

export interface ReviewField {
  value: string;
  /** How sure the scan was about `value` (before any user edit). */
  confidence: Confidence;
  /** False while a value the scan was unsure of has not been checked by the user. */
  confirmed: boolean;
  /** The user typed or picked this value themselves. */
  manual: boolean;
  note?: ReviewNote;
}

export interface OtherDate {
  date: string;
  monthOnly: boolean;
  raw: string;
}

export interface Review {
  name: ReviewField;
  brand: ReviewField;
  expiry: ReviewField;
  manufacturing: ReviewField;
  batch: ReviewField;
  /** Competing readings the user must choose between. Non-empty means the field is still open. */
  expiryOptions: DateCandidate[];
  manufacturingOptions: DateCandidate[];
  /** Dates found with no label. Never used unless the user assigns one. */
  otherDates: OtherDate[];
}

export type Badge = 'high' | 'verify' | 'none' | 'manual';
export type Problem = 'pickExpiry' | 'pickManufacturing' | 'confirm' | 'manufacturingAfterExpiry';

const EMPTY: ReviewField = { value: '', confidence: 'none', confirmed: true, manual: false };

function textField(c: { value: string; confidence: 'high' | 'verify' } | null): ReviewField {
  return c ? { value: c.value, confidence: c.confidence, confirmed: true, manual: false } : EMPTY;
}

/** The same printed date read the other way round (05/06 as 6 May), when that is a real date. */
function swapped(c: DateCandidate): DateCandidate | null {
  const p = parseDate(c.date);
  if (!c.ambiguous || c.monthOnly || !p || p.d > 12 || p.d === p.m) return null;
  const date = `${String(p.y).padStart(4, '0')}-${String(p.d).padStart(2, '0')}-${String(p.m).padStart(2, '0')}`;
  return parseDate(date) ? { ...c, date } : null;
}

function noteOf(c: DateCandidate): ReviewNote | undefined {
  if (c.note === 'shelfLife' && c.shelfLife) return { kind: 'shelfLife', ...c.shelfLife };
  return c.note === 'order' ? { kind: 'order' } : undefined;
}

/** One candidate is pre-filled (and flagged if unsure). Competing readings are never settled for the user. */
function dateField(list: DateCandidate[]): { field: ReviewField; options: DateCandidate[] } {
  if (list.length === 0) return { field: EMPTY, options: [] };
  const other = list.length === 1 ? swapped(list[0]) : null;
  if (list.length > 1 || other) {
    const options = other ? [list[0], other] : list;
    return { field: { value: '', confidence: 'verify', confirmed: true, manual: false }, options };
  }
  const c = list[0];
  return {
    field: {
      value: c.date,
      confidence: c.confidence,
      confirmed: c.confidence === 'high',
      manual: false,
      note: noteOf(c),
    },
    options: [],
  };
}

export function buildReview(parsed: ParsedPackaging): Review {
  const expiry = dateField(parsed.expiry);
  const manufacturing = dateField(parsed.manufacturing);
  return {
    name: textField(parsed.name),
    brand: textField(parsed.brand),
    expiry: expiry.field,
    manufacturing: manufacturing.field,
    batch: textField(parsed.batch[0] ?? null),
    expiryOptions: expiry.options,
    manufacturingOptions: manufacturing.options,
    otherDates: parsed.unlabeled.map((u) => ({ date: u.date, monthOnly: u.monthOnly, raw: u.raw })),
  };
}

export function badgeOf(field: ReviewField, hasOptions = false): Badge {
  if (field.manual) return 'manual';
  if (field.value === '') return hasOptions ? 'verify' : 'none';
  return field.confirmed && field.confidence === 'high' ? 'high' : 'verify';
}

/** The user typed or picked this value, so it counts as checked. */
export function editField(_field: ReviewField, value: string): ReviewField {
  return { value, confidence: 'none', confirmed: true, manual: value.trim() !== '' };
}

export function confirmField(field: ReviewField): ReviewField {
  return { ...field, confirmed: true };
}

type DateKey = 'expiry' | 'manufacturing';

export function chooseOption(review: Review, key: DateKey, date: string): Review {
  const field = editField(review[key], date);
  return key === 'expiry'
    ? { ...review, expiry: field, expiryOptions: [] }
    : { ...review, manufacturing: field, manufacturingOptions: [] };
}

export function assignOtherDate(review: Review, key: DateKey, date: string): Review {
  const other = review.otherDates.find((d) => d.date === date);
  // Month/year only: an expiry runs to the end of the month, a manufacturing date starts at its beginning.
  const value =
    other?.monthOnly && key === 'manufacturing'
      ? firstDayOf(Number(date.slice(0, 4)), Number(date.slice(5, 7)))
      : date;
  return chooseOption(review, key, value);
}

/** Why "Use these details" must wait, or null when the review can be accepted. */
export function problemOf(review: Review): Problem | null {
  if (review.expiryOptions.length > 0 && review.expiry.value === '') return 'pickExpiry';
  if (review.manufacturingOptions.length > 0 && review.manufacturing.value === '')
    return 'pickManufacturing';
  if (
    (review.expiry.value !== '' && !review.expiry.confirmed) ||
    (review.manufacturing.value !== '' && !review.manufacturing.confirmed)
  )
    return 'confirm';
  const { expiry, manufacturing } = review;
  if (
    expiry.value &&
    manufacturing.value &&
    parseDate(expiry.value) &&
    parseDate(manufacturing.value) &&
    daysBetween(manufacturing.value, expiry.value) < 0
  )
    return 'manufacturingAfterExpiry';
  return null;
}

export function toResult(review: Review): ScanDetails {
  return {
    name: review.name.value.trim(),
    brand: review.brand.value.trim(),
    expiryDate: review.expiry.value,
    manufacturingDate: review.manufacturing.value,
    batchNumber: review.batch.value.trim(),
  };
}

/**
 * Product name and brand from a barcode lookup are more reliable than a guess from packaging text, so they
 * replace it. Anything the user typed in the review is left alone.
 */
export function applyLookup(review: Review, product: ProductMetadata): Review {
  const fromLookup = (field: ReviewField, value: string | null): ReviewField =>
    field.manual || !value ? field : { value, confidence: 'high', confirmed: true, manual: false };
  return {
    ...review,
    name: fromLookup(review.name, product.name),
    brand: fromLookup(review.brand, product.brand),
  };
}
