import { daysInMonth, formatDate } from '../dates';

/** A date-shaped piece of text found in a line. */
export interface DateToken {
  start: number;
  end: number;
  raw: string;
  year: number;
  month: number;
  /** null when only month and year are printed. */
  day: number | null;
  /** Day/month could be swapped, or a two-digit year could really be a day or month. */
  ambiguous: boolean;
  /** Letters such as O, I or L were read as digits. */
  guessedDigits: boolean;
  /** Short or noisy shapes (two-digit year, "12.50"). Only trusted when a label points at them. */
  weak: boolean;
}

// O, I and L are what OCR most often returns for 0 and 1 (input is upper-cased first).
const D = '[0-9OIL]';
// OCR engines often return | or \\ for the slash in a printed date (seen from ML Kit on a real device).
const SEP = '[-/.|\\\\]';
const YEAR = `(${D}{4}|${D}{2})`;
const MONTHS =
  'JAN(?:UARY)?|FEB(?:RUARY)?|MAR(?:CH)?|APR(?:IL)?|MAY|JUN(?:E)?|JUL(?:Y)?|AUG(?:UST)?|SEP(?:T(?:EMBER)?)?|OCT(?:OBER)?|NOV(?:EMBER)?|DEC(?:EMBER)?';
const MONTH_INDEX = [
  'JAN',
  'FEB',
  'MAR',
  'APR',
  'MAY',
  'JUN',
  'JUL',
  'AUG',
  'SEP',
  'OCT',
  'NOV',
  'DEC',
];

/** In priority order: a longer shape wins over the shorter one hidden inside it. */
const PATTERNS = {
  iso: new RegExp(`(${D}{4})\\s*${SEP}\\s*(${D}{1,2})\\s*${SEP}\\s*(${D}{1,2})(?![0-9])`, 'g'),
  dmy: new RegExp(`(${D}{1,2})\\s*(${SEP})\\s*(${D}{1,2})\\s*${SEP}\\s*${YEAR}(?![0-9])`, 'g'),
  named: new RegExp(
    `(?:(${D}{1,2})\\s*${SEP}?\\s*)?(${MONTHS})(?![A-Z])\\.?\\s*[-/.,'|\\\\]?\\s*${YEAR}(?![0-9])`,
    'g',
  ),
  my: new RegExp(`(${D}{1,2})\\s*(${SEP})\\s*${YEAR}(?![0-9])`, 'g'),
} as const;

const digits = (s: string) => Number(s.replace(/O/g, '0').replace(/[IL]/g, '1'));
const letterCount = (s: string) => (s.match(/[OIL]/g) ?? []).length;
const digitCount = (s: string) => (s.match(/[0-9]/g) ?? []).length;

function year(s: string): number | null {
  const y = digits(s);
  if (s.length === 2) return 2000 + y;
  return y >= 2000 && y <= 2100 ? y : null;
}

/** Looks like OCR noise rather than a date: more guessed digits than real ones. */
function tooNoisy(raw: string): boolean {
  const letters = letterCount(raw.replace(new RegExp(`(?:${MONTHS})[A-Z]*`, 'g'), ''));
  return letters * 2 > digitCount(raw);
}

function make(
  m: RegExpMatchArray,
  y: number | null,
  mo: number,
  d: number | null,
  extra: Pick<DateToken, 'ambiguous' | 'weak'>,
): DateToken | null {
  if (y === null || mo < 1 || mo > 12) return null;
  if (d !== null && (d < 1 || d > daysInMonth(y, mo))) return null;
  const raw = m[0];
  const start = m.index ?? 0;
  return {
    start,
    end: start + raw.length,
    raw: raw.trim(),
    year: y,
    month: mo,
    day: d,
    guessedDigits:
      letterCount(raw.replace(new RegExp(`(?:${MONTHS})[A-Z]*`, 'g'), '')) > 0 ||
      /[|\\\\]/.test(raw),
    ...extra,
  };
}

/**
 * Finds every date in an (already upper-cased) line.
 * Text that looks like a date but is impossible (31/02/2027) is consumed and dropped, so a shorter
 * shape inside it (02/2027) is never reported in its place.
 */
export function findDateTokens(line: string): DateToken[] {
  const consumed: [number, number][] = [];
  const out: DateToken[] = [];
  const overlaps = (s: number, e: number) => consumed.some(([a, b]) => s < b && e > a);

  for (const [name, re] of Object.entries(PATTERNS)) {
    re.lastIndex = 0;
    for (const m of line.matchAll(re)) {
      const start = m.index ?? 0;
      const end = start + m[0].length;
      const prev = start > 0 ? line[start - 1] : '';
      const startsWithLetter = name === 'named' && !m[1];
      if (startsWithLetter ? /[A-Z]/.test(prev) : /[0-9]/.test(prev)) continue;
      if (overlaps(start, end)) continue;
      consumed.push([start, end]);
      if (tooNoisy(m[0])) continue;

      let token: DateToken | null = null;
      if (name === 'iso') {
        token = make(m, year(m[1]), digits(m[2]), digits(m[3]), { ambiguous: false, weak: false });
      } else if (name === 'dmy') {
        const a = digits(m[1]);
        const b = digits(m[3]);
        const y = year(m[4]);
        const weak = m[4].length === 2;
        if (a > 12 && b <= 12) token = make(m, y, b, a, { ambiguous: false, weak });
        else if (a <= 12 && b > 12) token = make(m, y, a, b, { ambiguous: true, weak });
        else token = make(m, y, b, a, { ambiguous: a !== b, weak });
      } else if (name === 'named') {
        const mo = MONTH_INDEX.indexOf(m[2].slice(0, 3)) + 1;
        const day = m[1] ? digits(m[1]) : null;
        const twoDigit = m[3].length === 2;
        token = make(m, year(m[3]), mo, day, { ambiguous: day === null && twoDigit, weak: false });
      } else {
        const a = digits(m[1]);
        const twoDigit = m[3].length === 2;
        token = make(m, year(m[3]), a, null, {
          ambiguous: twoDigit && digits(m[3]) <= 12, // 05/06 could be 5 June
          weak: twoDigit || m[2] === '.',
        });
      }
      if (token) out.push({ ...token, start, end });
    }
  }
  return out.sort((a, b) => a.start - b.start);
}

export function lastDayOf(y: number, m: number): string {
  return formatDate(y, m, daysInMonth(y, m));
}
export function firstDayOf(y: number, m: number): string {
  return formatDate(y, m, 1);
}
