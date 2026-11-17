import { findDateTokens, firstDayOf, lastDayOf, type DateToken } from './dates';
import type { DateCandidate, OcrLine, ParsedPackaging, TextCandidate } from './types';

export type { Confidence, DateCandidate, OcrLine, ParsedPackaging, TextCandidate } from './types';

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
  /\b(MRP|NET|QTY|WT|INGREDIENTS?|NUTRITION|STORE|KEEP|FSSAI|PRICE|CUSTOMER|CARE|WWW|HTTPS?|MARKETED|MANUFACTURED|PACKED|BATCH|LOT)\b/;

function suggestName(lines: OcrLine[], isPlain: (upper: string) => boolean): TextCandidate | null {
  let best: { text: string; height: number; top: number } | null = null;
  for (const l of lines) {
    if (l.height === undefined || !Number.isFinite(l.height)) continue;
    const text = l.text.trim();
    const letters = (text.match(/\p{L}/gu) ?? []).length;
    if (text.length < 3 || text.length > 60 || letters < 3 || letters / text.length < 0.6) continue;
    const upper = text.toUpperCase();
    if (NAME_REJECT.test(upper) || !isPlain(upper)) continue;
    const top = l.top ?? 0;
    if (!best || l.height > best.height || (l.height === best.height && top < best.top)) {
      best = { text, height: l.height, top };
    }
  }
  return best ? { value: best.text, confidence: 'verify' } : null;
}

/**
 * Turns recognised packaging text into candidates. This step only interprets text; it never calls OCR,
 * never picks between competing dates, and never derives one date from another.
 */
export function parsePackaging(input: OcrLine[]): ParsedPackaging {
  const expiry: DateCandidate[] = [];
  const manufacturing: DateCandidate[] = [];
  const unlabeled: DateCandidate[] = [];
  const batch: TextCandidate[] = [];
  const upperLines: string[] = [];

  let pendingKind: Kind | null = null; // a label at the end of the previous line, waiting for its date
  let pendingBatch = false;

  for (const raw of input) {
    const line = (raw.text ?? '').replace(/\s+/g, ' ').trim().toUpperCase().slice(0, MAX_LINE);
    upperLines.push(line);
    if (line === '') {
      continue;
    }
    const labels = findLabels(line);
    const tokens = findDateTokens(line);

    tokens.forEach((t, i) => {
      const prevEnd = i > 0 ? tokens[i - 1].end : 0;
      const label = [...labels]
        .reverse()
        .find((l) => l.end <= t.start && l.start >= prevEnd && t.start - l.end <= MAX_LABEL_GAP);
      let kind: Kind | null = label?.kind ?? null;
      if (!kind && i === 0 && pendingKind) kind = pendingKind;
      if (kind === null && t.weak) return; // "12/27" or "12.50" without a label is noise
      const c = toCandidate(t, kind);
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
  }

  const isPlain = (upper: string) =>
    findLabels(upper).length === 0 && findDateTokens(upper).length === 0;

  return {
    expiry: dedupe(expiry),
    manufacturing: dedupe(manufacturing),
    unlabeled: dedupe(unlabeled).filter(
      (u) =>
        !expiry.some((c) => c.date === u.date) && !manufacturing.some((c) => c.date === u.date),
    ),
    batch: dedupeText(batch),
    name: suggestName(
      input.map((l) => ({ ...l, text: l.text ?? '' })),
      isPlain,
    ),
    brand: null,
  };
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
