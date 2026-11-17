import type { DateString } from './types';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MS_PER_DAY = 86_400_000;
const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isLeapYear(y: number): boolean {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
}

export function daysInMonth(y: number, m: number): number {
  return [31, isLeapYear(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
}

export function parseDate(s: string): { y: number; m: number; d: number } | null {
  const match = ISO_RE.exec(s);
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  if (y < 1900 || y > 2200 || m < 1 || m > 12 || d < 1 || d > daysInMonth(y, m)) return null;
  return { y, m, d };
}

export function isValidDate(s: unknown): s is DateString {
  return typeof s === 'string' && parseDate(s) !== null;
}

export function formatDate(y: number, m: number, d: number): DateString {
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** Days since 1970-01-01 for a calendar date. UTC based, so DST can't affect it. */
export function toDayNumber(s: DateString): number {
  const p = parseDate(s);
  if (!p) throw new Error(`Invalid date: ${s}`);
  return Math.round(Date.UTC(p.y, p.m - 1, p.d) / MS_PER_DAY);
}

export function fromDayNumber(n: number): DateString {
  const dt = new Date(n * MS_PER_DAY);
  return formatDate(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

/** Whole calendar days from `from` to `to` (positive when `to` is later). */
export function daysBetween(from: DateString, to: DateString): number {
  return toDayNumber(to) - toDayNumber(from);
}

export function addDays(s: DateString, n: number): DateString {
  return fromDayNumber(toDayNumber(s) + n);
}

/** Adds calendar months, clamping to the last day of a shorter month (31 Jan + 1 month = 28/29 Feb). */
export function addMonths(s: DateString, n: number): DateString {
  const p = parseDate(s);
  if (!p) throw new Error(`Invalid date: ${s}`);
  const index = p.y * 12 + (p.m - 1) + n;
  const y = Math.floor(index / 12);
  const m = (index % 12) + 1;
  return formatDate(y, m, Math.min(p.d, daysInMonth(y, m)));
}

/** The device-local calendar date for an instant. */
export function localDateOf(now: Date): DateString {
  return formatDate(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

/** Build a local Date at the given calendar day and time of day. */
export function localDateTime(s: DateString, hour: number, minute: number): Date {
  const p = parseDate(s);
  if (!p) throw new Error(`Invalid date: ${s}`);
  return new Date(p.y, p.m - 1, p.d, hour, minute, 0, 0);
}

/** "16 Oct 2026" */
export function displayDate(s: DateString): string {
  const p = parseDate(s);
  if (!p) return s;
  return `${p.d} ${MONTHS[p.m - 1]} ${p.y}`;
}

/** Converts a picker Date (local) to a calendar string. */
export function dateToString(d: Date): DateString {
  return localDateOf(d);
}

/** Converts a calendar string to a Date at local noon (safe from DST edge cases). */
export function stringToPickerDate(s: DateString): Date {
  const p = parseDate(s);
  if (!p) return new Date();
  return new Date(p.y, p.m - 1, p.d, 12, 0, 0, 0);
}
