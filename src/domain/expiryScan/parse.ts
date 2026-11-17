import { addDays, addMonths } from '../dates';
import { findDateTokens, firstDayOf, lastDayOf, type DateToken } from './dates';
import type {
  BrandCandidate,
  CodeCandidate,
  DateCandidate,
  OcrLine,
  ParsedPackaging,
  ShelfLife,
  TextCandidate,
} from './types';

export type {
  BrandCandidate,
  CodeCandidate,
  Confidence,
  DateCandidate,
  OcrLine,
  ParsedPackaging,
  ShelfLife,
  TextCandidate,
} from './types';

/** Lines longer than this are not packaging text; cutting them keeps matching fast on garbage input. */
const MAX_LINE = 300;
/** How much text may sit between a label and its date ("EXP DATE :", "BEST BEFORE END OF"). */
const MAX_LABEL_GAP = 14;

type Kind = 'exp' | 'mfg' | 'pkd';
interface Label {
  kind: Kind;
  start: number;
  end: number;
}

const LABELS: [Kind, string][] = [
  [
    'exp',
    'EXPIRY\\s*DATE|EXPIRY|EXPIRES|EXPIRE|EXP(?:\\s*DATE)?|BEST\\s*BEFORE(?:\\s*END(?:\\s*OF)?)?|BEST\\s*BY|BBE|BBD|BB|USE\\s*BY|USE\\s*BEFORE|CONSUME\\s*BEFORE|CONSUME\\s*BY',
  ],
  [
    'mfg',
    'MANUFACTURING\\s*DATE|MANUFACTURE\\s*DATE|MANUFACTURED(?:\\s*(?:ON|DATE))?|MFG|MFD|MADE\\s*ON',
  ],
  ['pkd', 'PACKED(?:\\s*ON)?|PACKAGED(?:\\s*ON)?|PKD'],
];
// "MANUFACTURED BY Acme Ltd" names a company, not a date.
const LABEL_RES = LABELS.map(
  ([kind, alts]) =>
    [kind, new RegExp(`(^|[^A-Z0-9])(${alts})(?![A-Z])(?!\\s*(?:BY|AT|IN)\\b)\\.?`, 'g')] as const,
);

const BATCH_LABEL =
  '(?:BATCH(?:\\s*(?:NO|NUMBER|NUM))?|B\\.?\\s?NO|LOT(?:\\s*(?:NO|NUMBER|NUM))?)(?![A-Z])\\.?\\s*[:#\\-]?\\s*';
const BATCH_RE = new RegExp(
  `(^|[^A-Z0-9])${BATCH_LABEL}([A-Z0-9][A-Z0-9\\-/.]{2,19})?(?![A-Z0-9])`,
  'g',
);
const BATCH_ONLY_LABEL = new RegExp(`(^|[^A-Z0-9])${BATCH_LABEL}$`);
const BATCH_VALUE = /^([A-Z0-9][A-Z0-9\-/.]{2,19})(?![A-Z0-9])/;
const NOT_A_BATCH = new Set([
  'EXP',
  'EXPIRY',
  'MFG',
  'MFD',
  'BEST',
  'USE',
  'BB',
  'MRP',
  'DATE',
  'PKD',
  'NO',
]);

function findLabels(line: string): Label[] {
  const out: Label[] = [];
  for (const [kind, re] of LABEL_RES) {
    re.lastIndex = 0;
    for (const m of line.matchAll(re)) {
      const start = (m.index ?? 0) + m[1].length;
      out.push({ kind, start, end: start + m[2].length });
    }
  }
  return out.sort((a, b) => a.start - b.start);
}

function toCandidate(t: DateToken, kind: Kind | null): DateCandidate {
  const monthOnly = t.day === null;
  const first = kind === 'mfg' || kind === 'pkd';
  const date =
    t.day !== null
      ? `${String(t.year).padStart(4, '0')}-${String(t.month).padStart(2, '0')}-${String(t.day).padStart(2, '0')}`
      : first
        ? firstDayOf(t.year, t.month)
        : lastDayOf(t.year, t.month);
  const uncertain = t.ambiguous || t.guessedDigits || kind === 'pkd';
  return {
    date,
    confidence: uncertain ? 'verify' : 'high',
    raw: t.raw,
    monthOnly,
    ambiguous: t.ambiguous || t.guessedDigits,
  };
}

/** Removes repeated dates, keeping the surest reading of each, in reading order. */
function dedupe(list: DateCandidate[]): DateCandidate[] {
  const out: DateCandidate[] = [];
  for (const c of list) {
    const i = out.findIndex((o) => o.date === c.date);
    if (i === -1) out.push(c);
    else if (out[i].confidence === 'verify' && c.confidence === 'high') out[i] = c;
  }
  return out;
}

const NAME_REJECT =
  /\b(MRP|NET|QTY|WT|INGREDIENTS?|NUTRITION|STORE|KEEP|FSSAI|PRICE|CUSTOMER|CARE|WWW|HTTPS?|MARKETED|MANUFACTURED|PACKED|BATCH|LOT|TRADEMARK|REGISTERED)\b/;

function suggestName(
  lines: OcrLine[],
  isPlain: (upper: string) => boolean,
  isLogo: (text: string) => boolean,
): TextCandidate | null {
  let best: { text: string; height: number; top: number } | null = null;
  for (const l of lines) {
    if (l.height === undefined || !Number.isFinite(l.height)) continue;
    const text = l.text.trim();
    const letters = (text.match(/\p{L}/gu) ?? []).length;
    if (text.length < 3 || text.length > 60 || letters < 3 || letters / text.length < 0.6) continue;
    const upper = text.toUpperCase();
    if (NAME_REJECT.test(upper) || !isPlain(upper) || isLogo(text)) continue;
    const top = l.top ?? 0;
    if (!best || l.height > best.height || (l.height === best.height && top < best.top)) {
      best = { text, height: l.height, top };
    }
  }
  return best ? { value: best.text, confidence: 'verify' } : null;
}

/** The ordinary date for a candidate when it is used as a manufacturing date (month/year starts the month). */
const asManufacturing = (c: DateCandidate): string =>
  c.monthOnly ? `${c.date.slice(0, 8)}01` : c.date;

// --- unlabelled dates: first is manufacturing, second is expiry ------------------------------------------------

function inferFromOrder(
  expiry: DateCandidate[],
  manufacturing: DateCandidate[],
  unlabeled: DateCandidate[],
  weakPool: DateCandidate[],
): void {
  const pool: DateCandidate[] = [];
  for (const c of [...unlabeled, ...weakPool].sort((a, b) => (a.order ?? 0) - (b.order ?? 0))) {
    if (!pool.some((p) => p.date === c.date)) pool.push(c);
  }
  const guess = (c: DateCandidate, as: 'mfg' | 'exp'): DateCandidate => ({
    ...c,
    date: as === 'mfg' ? asManufacturing(c) : c.date,
    confidence: 'verify',
    note: 'order',
    weak: undefined,
  });
  const used = new Set<string>();
  if (expiry.length === 0 && manufacturing.length === 0 && pool.length === 2) {
    if (asManufacturing(pool[0]) < pool[1].date) {
      manufacturing.push(guess(pool[0], 'mfg'));
      expiry.push(guess(pool[1], 'exp'));
      pool.forEach((c) => used.add(c.date));
    }
  } else if (expiry.length === 1 && manufacturing.length === 0 && pool.length === 1) {
    if (asManufacturing(pool[0]) < expiry[0].date) {
      manufacturing.push(guess(pool[0], 'mfg'));
      used.add(pool[0].date);
    }
  } else if (manufacturing.length === 1 && expiry.length === 0 && pool.length === 1) {
    if (pool[0].date > manufacturing[0].date) {
      expiry.push(guess(pool[0], 'exp'));
      used.add(pool[0].date);
    }
  }
  if (used.size > 0) {
    for (let i = unlabeled.length - 1; i >= 0; i--)
      if (used.has(unlabeled[i].date)) unlabeled.splice(i, 1);
  }
}

// --- "best before 12 months" ------------------------------------------------------------------------------------

const UNIT_RE = '(MONTHS?|MTHS?|YEARS?|YRS?|WEEKS?|DAYS?)';
const SHELF_BEFORE = new RegExp(
  `(?:BEST\\s*BEFORE|BEST\\s*BY|USE\\s*(?:WITHIN|BY|BEFORE)|CONSUME\\s*(?:WITHIN|BEFORE|BY)|SHELF\\s*LIFE|EXPIRES?\\s*(?:IN|WITHIN)|VALID\\s*(?:FOR|UP\\s*TO)|EXP(?:IRY)?|BB)[^A-Z0-9]{0,12}(?:OF\\s*)?(\\d{1,2})\\s*${UNIT_RE}\\b`,
);
const SHELF_FROM = new RegExp(
  `(\\d{1,2})\\s*${UNIT_RE}\\s*(?:FROM|OF|AFTER)\\s*(?:THE\\s*)?(?:DATE\\s*OF\\s*)?(?:MANUFACTURE|MANUFACTURING|MFG|MFD|PACKING|PACKAGING|PACKED|PKD)`,
);
const RANGE: Record<ShelfLife['unit'], number> = { days: 1825, weeks: 260, months: 60, years: 5 };

function findShelfLife(upperLines: string[]): ShelfLife | null {
  // Joined, because the OCR often splits "BEST BEFORE / 12 MONTHS / FROM MFG" over several lines.
  const text = upperLines.join(' ').replace(/\s+/g, ' ');
  const m = SHELF_BEFORE.exec(text) ?? SHELF_FROM.exec(text);
  if (!m) return null;
  const amount = Number(m[1]);
  const unit: ShelfLife['unit'] = m[2].startsWith('Y')
    ? 'years'
    : m[2].startsWith('W')
      ? 'weeks'
      : m[2].startsWith('D')
        ? 'days'
        : 'months';
  return amount >= 1 && amount <= RANGE[unit] ? { amount, unit } : null;
}

function addShelfLife(date: string, life: ShelfLife): string {
  switch (life.unit) {
    case 'days':
      return addDays(date, life.amount);
    case 'weeks':
      return addDays(date, life.amount * 7);
    case 'years':
      return addMonths(date, life.amount * 12);
    default:
      return addMonths(date, life.amount);
  }
}

// --- code-like words as a batch guess -----------------------------------------------------------------------------

const CODE_RE = /^[A-Z0-9][A-Z0-9\-/]{3,14}$/;
const NOT_A_CODE_LINE = /FSSAI|\bLIC|\bPH\b|\bTEL\b|\bCALL\b|WWW|HTTP|@|\bPIN\b|\bCIN\b/;
const NOT_A_CODE_WORD =
  /^(\d+(\.\d+)?(G|GM|GMS|KG|ML|L|LTR|MG|OZ|PCS|PC|PKT)|RS\d+|MRP\d*|E\d{3}[A-Z]?|INS\d+[A-Z]?|\d+(ST|ND|RD|TH|X))$/;

function findCodes(lines: { stripped: string; near: boolean }[]): CodeCandidate[] {
  const out: CodeCandidate[] = [];
  lines.forEach((line, i) => {
    if (NOT_A_CODE_LINE.test(line.stripped)) return;
    for (const raw of line.stripped.split(/[\s,;:|()]+/)) {
      const word = raw.replace(/^[^A-Z0-9]+|[^A-Z0-9]+$/g, '');
      if (!CODE_RE.test(word) || !/[A-Z]/.test(word) || !/[0-9]/.test(word)) continue;
      if (NOT_A_BATCH.has(word) || NOT_A_CODE_WORD.test(word)) continue;
      const score = line.near ? 2 : lines[i - 1]?.near || lines[i + 1]?.near ? 1 : 0;
      if (!out.some((c) => c.value === word)) out.push({ value: word, score });
    }
  });
  return out.sort((a, b) => b.score - a.score).slice(0, 5);
}

// --- brand: trademark mark, "trademark of", or the company that markets the pack ------------------------------------

/** ™ ® © ℠ (R) (TM) TM. OCR often returns © or "(R)" for ®. */
const MARK = '(?:™|®|©|℠|\\(\\s*R\\s*\\)|\\(\\s*TM\\s*\\)|\\bTM\\b)';
const MARK_RE = new RegExp(MARK, 'iu');
const NOT_A_BRAND =
  /^(EXP|EXPIRY|MFG|MFD|BATCH|LOT|MRP|NET|WT|PRODUCT|BRAND|REGISTERED|TRADEMARK|FSSAI|VEG|NON|THE|AND|OF|BY)$/i;
const LEGAL_SUFFIX =
  /\s+(?:PVT\.?|PRIVATE|LTD\.?|LIMITED|INC\.?|LLC|CORP\.?|CO\.?|COMPANY)(?:\s.*)?$/i;

function cleanWord(w: string): string {
  return w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}&.]+$/gu, '');
}

/** The brand attached to a ™/® mark on one line. A mark in the middle of a line names the one word before it. */
function brandFromMark(text: string): string | null {
  const m = MARK_RE.exec(text);
  if (!m || m.index === undefined) return null;
  const before = text.slice(0, m.index).trim().split(/\s+/).map(cleanWord).filter(Boolean);
  const after = text.slice(m.index + m[0].length).replace(/[^\p{L}\p{N}]/gu, '');
  const wanted = after.length >= 2 ? 1 : 3; // at the end of the line the whole capitalised name is the brand
  const picked: string[] = [];
  for (let k = before.length - 1; k >= 0 && picked.length < wanted; k--) {
    const w = before[k];
    const ok = picked.length === 0 ? /\p{L}{2}/u.test(w) : /^\p{Lu}/u.test(w);
    if (!ok || NOT_A_BRAND.test(w)) break;
    picked.unshift(w);
  }
  return picked.length > 0 ? picked.join(' ') : null;
}

/** Cuts a company/trademark-owner phrase at the first comma, bracket or sentence end and drops "Pvt. Ltd.". */
function tidyCompany(raw: string): string | null {
  let name = raw
    .split(/[,;(]|\.\s+\p{Lu}/u)[0]
    .trim()
    .replace(/\.$/, '');
  for (let i = 0; i < 3 && LEGAL_SUFFIX.test(name); i++)
    name = name.replace(LEGAL_SUFFIX, '').trim();
  return name.length >= 2 && name.length <= 50 && /\p{L}{2}/u.test(name) && !NOT_A_BRAND.test(name)
    ? name
    : null;
}

const TRADEMARK_OF = /(?:REGISTERED\s+)?TRADE\s*MARKS?\s+OF\s+(.+)/i;
const COMPANY_BY =
  /(?:MARKETED|MKTD|MANUFACTURED|MFD|MFG|PACKED|DISTRIBUTED|IMPORTED)(?:\s*(?:&|AND)\s*(?:MARKETED|MKTD|MANUFACTURED|MFD|PACKED))?\s*BY\s*[:\-]?\s*(.*)$/i;

function findBrands(lines: string[]): BrandCandidate[] {
  const trademark: BrandCandidate[] = [];
  const company: BrandCandidate[] = [];
  const add = (list: BrandCandidate[], value: string | null, source: BrandCandidate['source']) => {
    if (value && !list.some((b) => b.value.toLowerCase() === value.toLowerCase())) {
      list.push({ value, source });
    }
  };
  // A mark that the OCR put on a line of its own belongs to the line above.
  const joined = lines.reduce<string[]>((out, line) => {
    const alone = line.trim().replace(MARK_RE, '').trim() === '' && MARK_RE.test(line);
    if (alone && out.length > 0) out[out.length - 1] = `${out[out.length - 1]} ${line.trim()}`;
    else out.push(line);
    return out;
  }, []);
  joined.forEach((line, i) => {
    add(trademark, brandFromMark(line), 'trademark');
    const tm = TRADEMARK_OF.exec(line);
    if (tm) add(trademark, tidyCompany(tm[1]), 'trademark');
    const by = COMPANY_BY.exec(line);
    if (by)
      add(company, tidyCompany(by[1].trim() === '' ? (joined[i + 1] ?? '') : by[1]), 'company');
  });
  return [...trademark, ...company];
}

/** Whether a line carries a trademark mark, i.e. is a logo or brand line rather than a product name. */
export const hasTrademarkMark = (text: string): boolean => MARK_RE.test(text);

/**
 * Reads ONE frame of recognised text. Within the frame it may suggest that two unlabelled dates are
 * "manufacturing, then expiry" (always flagged for verification); nothing is calculated here.
 */
export function parseFrame(input: OcrLine[]): ParsedPackaging {
  const expiry: DateCandidate[] = [];
  const manufacturing: DateCandidate[] = [];
  const unlabeled: DateCandidate[] = [];
  const weakPool: DateCandidate[] = [];
  const batch: TextCandidate[] = [];
  const upperLines: string[] = [];
  const codeLines: { stripped: string; near: boolean }[] = [];

  let pendingKind: Kind | null = null; // a label at the end of the previous line, waiting for its date
  let pendingBatch = false;

  input.forEach((raw, lineIndex) => {
    const line = (raw.text ?? '').replace(/\s+/g, ' ').trim().toUpperCase().slice(0, MAX_LINE);
    upperLines.push(line);
    if (line === '') {
      codeLines.push({ stripped: '', near: false });
      return;
    }
    const labels = findLabels(line);
    const tokens = findDateTokens(line);
    let stripped = line;
    for (const t of tokens)
      stripped = stripped.slice(0, t.start) + ' '.repeat(t.end - t.start) + stripped.slice(t.end);
    codeLines.push({ stripped, near: tokens.length > 0 || labels.length > 0 });

    tokens.forEach((t, i) => {
      const prevEnd = i > 0 ? tokens[i - 1].end : 0;
      const label = [...labels]
        .reverse()
        .find((l) => l.end <= t.start && l.start >= prevEnd && t.start - l.end <= MAX_LABEL_GAP);
      let kind: Kind | null = label?.kind ?? null;
      if (!kind && i === 0 && pendingKind) kind = pendingKind;
      const c = { ...toCandidate(t, kind), order: lineIndex * 1000 + t.start };
      if (kind === null && t.weak) {
        // "12/27" or "12.50" with no label is noise, unless it is half of a clear "first, second" pair.
        if (/[/\-|\\]/.test(t.raw)) weakPool.push({ ...c, weak: true });
        return;
      }
      (kind === 'exp' ? expiry : kind ? manufacturing : unlabeled).push(c);
    });

    const last = labels[labels.length - 1];
    pendingKind = last && !tokens.some((t) => t.start >= last.end) ? last.kind : null;

    // Batch / lot numbers.
    if (pendingBatch) {
      const m = BATCH_VALUE.exec(line);
      if (m && !isBatchNoise(m[1])) batch.push(batchCandidate(m[1]));
      pendingBatch = false;
    }
    BATCH_RE.lastIndex = 0;
    for (const m of line.matchAll(BATCH_RE)) {
      if (m[2]) {
        if (!isBatchNoise(m[2])) batch.push(batchCandidate(m[2]));
      }
    }
    if (BATCH_ONLY_LABEL.test(line)) pendingBatch = true;
  });

  const expiryList = dedupe(expiry);
  const mfgList = dedupe(manufacturing);
  const unlabeledList = dedupe(unlabeled).filter(
    (u) => !expiryList.some((c) => c.date === u.date) && !mfgList.some((c) => c.date === u.date),
  );
  inferFromOrder(expiryList, mfgList, unlabeledList, weakPool);
  const brands = findBrands(input.map((l) => (l.text ?? '').slice(0, MAX_LINE)));

  const isPlain = (upper: string) =>
    findLabels(upper).length === 0 && findDateTokens(upper).length === 0;

  return {
    expiry: expiryList,
    manufacturing: mfgList,
    unlabeled: unlabeledList,
    batch: dedupeText(batch),
    name: suggestName(
      input.map((l) => ({ ...l, text: l.text ?? '' })),
      isPlain,
      hasTrademarkMark,
    ),
    brand: brands[0] ? { value: brands[0].value, confidence: 'verify' } : null,
    brands,
    shelfLife: findShelfLife(upperLines),
    codes: findCodes(codeLines),
  };
}

/**
 * Completes what one or more frames could not: with a manufacturing date and a printed shelf life but no
 * printed expiry, works the expiry out; with no labelled batch number, offers the best code-like word.
 * Everything added here is flagged `verify`, so the user always confirms it.
 */
export function finalizePackaging(parsed: ParsedPackaging): ParsedPackaging {
  let { expiry, batch } = parsed;
  if (expiry.length === 0 && parsed.shelfLife && parsed.manufacturing.length === 1) {
    const base = parsed.manufacturing[0];
    const date = addShelfLife(base.date, parsed.shelfLife);
    expiry = [
      {
        date,
        confidence: 'verify',
        raw: `${base.raw} + ${parsed.shelfLife.amount} ${parsed.shelfLife.unit}`,
        monthOnly: false,
        ambiguous: base.ambiguous,
        note: 'shelfLife',
        shelfLife: parsed.shelfLife,
        // Only as sure as the less certain of the two readings it was calculated from.
        votes: Math.min(base.votes ?? 1, parsed.shelfLife.votes ?? 1),
      },
    ];
  }
  if (batch.length === 0 && parsed.codes.length > 0) {
    batch = [{ value: parsed.codes[0].value, confidence: 'verify', votes: parsed.codes[0].votes }];
  }
  return { ...parsed, expiry, batch };
}

/**
 * Turns recognised packaging text into candidates. This step only interprets text; it never calls OCR and
 * never silently settles between competing dates: every guess is flagged for the user to check.
 */
export function parsePackaging(input: OcrLine[]): ParsedPackaging {
  return finalizePackaging(parseFrame(input));
}

function isBatchNoise(value: string): boolean {
  const v = value.replace(/[-/.]+$/, '');
  return v.length < 3 || NOT_A_BATCH.has(v) || parseDateToken(v) !== null;
}

function batchCandidate(value: string): TextCandidate {
  const v = value.replace(/[-/.]+$/, '');
  return { value: v, confidence: /[0-9]/.test(v) ? 'high' : 'verify' };
}

function dedupeText(list: TextCandidate[]): TextCandidate[] {
  return list.filter((c, i) => list.findIndex((o) => o.value === c.value) === i);
}

/** Parses text that is exactly one printed date (used for typed or edited values). */
export function parseDateToken(s: string): DateCandidate | null {
  const text = s.replace(/\s+/g, ' ').trim().toUpperCase();
  if (text === '') return null;
  const tokens = findDateTokens(text);
  if (tokens.length !== 1 || tokens[0].start !== 0 || tokens[0].end < text.length) return null;
  return toCandidate(tokens[0], null);
}
