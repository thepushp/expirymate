import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

import { CATEGORIES, STORAGE_LOCATIONS, UNITS } from '@/domain/types';
import { NAMESPACES, resources } from '../index';
import { storageLabelKey } from '../labels';

type Json = { [k: string]: Json | string };

/** Flattens {a:{b:"x"}} to {"a.b":"x"}. */
function flatten(obj: Json, prefix = ''): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (typeof v === 'string') out[key] = v;
    else Object.assign(out, flatten(v, key));
  }
  return out;
}

const flat = (lng: 'en' | 'hi', ns: string) =>
  flatten((resources[lng] as Record<string, Json>)[ns]);
const placeholders = (s: string) => [...s.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((m) => m[1]).sort();

describe('English and Hindi dictionaries stay in sync', () => {
  it.each([...NAMESPACES])('%s: identical key sets', (ns) => {
    const en = Object.keys(flat('en', ns)).sort();
    const hi = Object.keys(flat('hi', ns)).sort();
    expect(hi.filter((k) => !en.includes(k))).toEqual([]); // extra keys in Hindi
    expect(en.filter((k) => !hi.includes(k))).toEqual([]); // missing Hindi translations
  });

  it.each([...NAMESPACES])('%s: same {{placeholders}} in every translation', (ns) => {
    const en = flat('en', ns);
    const hi = flat('hi', ns);
    const mismatched = Object.keys(en).filter(
      (k) => JSON.stringify(placeholders(en[k])) !== JSON.stringify(placeholders(hi[k] ?? '')),
    );
    expect(mismatched).toEqual([]);
  });

  it.each([...NAMESPACES])('%s: no empty strings, and Hindi actually contains Devanagari', (ns) => {
    const en = flat('en', ns);
    const hi = flat('hi', ns);
    expect(Object.entries(en).filter(([, v]) => v.trim() === '')).toEqual([]);
    expect(Object.entries(hi).filter(([, v]) => v.trim() === '')).toEqual([]);
    // Allowed to stay Latin: brand/technical tokens only.
    const latinOnly = Object.entries(hi).filter(([, v]) => !/[ऀ-ॿ]/.test(v));
    const allowed = /^(ExpiryMate( \{\{version\}\})?|\{\{label\}\}: \{\{value\}\})$/;
    expect(latinOnly.filter(([, v]) => !allowed.test(v))).toEqual([]);
  });

  it('every plural key has both forms in both languages', () => {
    for (const lng of ['en', 'hi'] as const) {
      for (const ns of NAMESPACES) {
        const keys = Object.keys(flat(lng, ns));
        for (const k of keys.filter((x) => x.endsWith('_one'))) {
          expect(keys).toContain(k.replace(/_one$/, '_other'));
        }
      }
    }
  });
});

describe('every dynamic key group covers all of its values', () => {
  const has = (ns: string, key: string) => key in flat('en', ns) && key in flat('hi', ns);
  it('categories, units, storage', () => {
    for (const c of CATEGORIES) expect(has('common', `categories.${c.key}`)).toBe(true);
    for (const u of UNITS) expect(has('common', `units.${u}`)).toBe(true);
    for (const l of STORAGE_LOCATIONS)
      expect(has('common', `storage.${storageLabelKey(l)}`)).toBe(true);
  });
  it('lookup failures, barcode problems, filters, themes and permission states', () => {
    for (const r of [
      'network',
      'timeout',
      'rate_limited',
      'server',
      'bad_response',
      'invalid_barcode',
    ]) {
      expect(has('scan', `error.${r}`)).toBe(true);
    }
    for (const r of ['empty', 'format', 'check_digit'])
      expect(has('scan', `invalid.${r}`)).toBe(true);
    for (const k of ['all', 'expired', 'today', 'soon', 'safe', 'low'])
      expect(has('inventory', `statusFilter.${k}`)).toBe(true);
    for (const k of ['expiry', 'name', 'added']) expect(has('inventory', `sort.${k}`)).toBe(true);
    for (const k of ['active', 'consumed', 'discarded'])
      expect(has('inventory', `view.${k}`)).toBe(true);
    for (const k of ['consumedTitle', 'discardedTitle'])
      expect(has('inventory', `empty.${k}`)).toBe(true);
    for (const k of ['system', 'light', 'dark'])
      expect(has('settings', `appearance.${k}`)).toBe(true);
    for (const k of ['granted', 'denied', 'undetermined'])
      expect(has('settings', `reminders.state.${k}`)).toBe(true);
    for (let i = 0; i < 12; i++) expect(has('common', `months.${i}`)).toBe(true);
  });
});

// ---------- source scanning ----------

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) {
      if (name !== '__tests__' && name !== 'locales' && name !== 'test-utils') walk(p, out);
    } else if (/\.(ts|tsx)$/.test(name)) out.push(p);
  }
  return out;
}
const SRC = join(__dirname, '..', '..');
const files = walk(SRC);

describe('translation keys used in the source exist', () => {
  const enAll: Record<string, Record<string, string>> = {};
  for (const ns of NAMESPACES) enAll[ns] = flat('en', ns);
  const exists = (ns: string, key: string) =>
    key in enAll[ns] ||
    `${key}_one` in enAll[ns] ||
    `${key}_other` in enAll[ns] ||
    Object.keys(enAll[ns]).some((k) => k.startsWith(`${key}.`));

  it('all literal t()/msg() keys resolve in English (and therefore Hindi, by parity)', () => {
    const missing: string[] = [];
    let checked = 0;
    for (const file of files) {
      const text = readFileSync(file, 'utf8');
      const nsMatch = [...text.matchAll(/useTranslation\(\s*(\[[^\]]*\]|'[^']*')/g)].flatMap((m) =>
        [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]),
      );
      const localNs = nsMatch.length ? nsMatch : ['common'];
      const calls = [...text.matchAll(/(?:\bt|\btc|tr\.t|\bmsg)\(\s*(['"`])([^'"`]+)\1/g)];
      for (const [, , raw] of calls) {
        if (raw.includes('${')) {
          const prefix = raw.slice(0, raw.indexOf('${')).replace(/\.$/, '');
          const [ns, path] = raw.includes(':') ? raw.split(':') : [localNs[0], raw];
          const group = path.slice(0, path.indexOf('${')).replace(/\.$/, '');
          if (group && !exists(raw.includes(':') ? ns : localNs[0], group))
            missing.push(`${relative(SRC, file)}: ${prefix}`);
          continue;
        }
        checked++;
        if (raw.includes(':')) {
          const [ns, key] = raw.split(':');
          if (!enAll[ns] || !exists(ns, key)) missing.push(`${relative(SRC, file)}: ${raw}`);
        } else if (!localNs.some((ns) => enAll[ns] && exists(ns, raw))) {
          missing.push(`${relative(SRC, file)}: ${raw} (in ${localNs.join(',')})`);
        }
      }
    }
    expect(checked).toBeGreaterThan(100);
    expect(missing).toEqual([]);
  });
});

describe('no hardcoded user-visible strings in UI code', () => {
  const uiFiles = files.filter((f) => /\.tsx$/.test(f));
  const ALLOWED_PROP_VALUES = new Set(['−', '+']);

  it('JSX text and common text props are translated', () => {
    const offenders: string[] = [];
    for (const file of uiFiles) {
      const text = readFileSync(file, 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/^\s*\/\/.*$/gm, '');
      // 1. literal text between JSX tags, e.g. <AppText>Hello</AppText>
      for (const m of text.matchAll(
        /(?<![=\-<])>\s*([^<>{}=;()]*?[A-Za-z]{2,}[^<>{}=;()]*?)\s*<\//g,
      )) {
        const t = m[1].trim();
        if (t && !/^[a-z]+\s*\|/.test(t)) offenders.push(`${relative(SRC, file)}: text "${t}"`);
      }
      // 2. user-facing props with a string literal
      for (const m of text.matchAll(
        /\b(title|label|placeholder|accessibilityLabel|accessibilityHint|message|hint|actionLabel)=("([^"]*)"|'([^']*)')/g,
      )) {
        const v = m[3] ?? m[4] ?? '';
        if (/[A-Za-z]{2,}/.test(v) && !ALLOWED_PROP_VALUES.has(v))
          offenders.push(`${relative(SRC, file)}: ${m[1]}="${v}"`);
      }
      // 3. Alert.alert with a literal title
      for (const m of text.matchAll(/Alert\.alert\(\s*(['"`])([^'"`]*[A-Za-z]{2,}[^'"`]*)\1/g)) {
        offenders.push(`${relative(SRC, file)}: Alert "${m[2]}"`);
      }
    }
    expect(offenders).toEqual([]);
  });
});
