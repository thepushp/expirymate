import { parsePackaging } from '@/domain/expiryScan/parse';
import type { OcrLine } from '@/domain/expiryScan/types';
import {
  applyLookup,
  assignOtherDate,
  badgeOf,
  buildReview,
  chooseOption,
  confirmField,
  editField,
  problemOf,
  toResult,
} from '../scanDetails';

const review = (...texts: string[]) =>
  buildReview(parsePackaging(texts.map((text): OcrLine => ({ text }))));

describe('buildReview', () => {
  it('prefills a single clearly printed expiry, manufacturing date and batch', () => {
    const r = review('EXP: 22/11/2026', 'MFG: 22/08/2026', 'LOT: AB12345');
    expect(toResult(r)).toMatchObject({
      expiryDate: '2026-11-22',
      manufacturingDate: '2026-08-22',
      batchNumber: 'AB12345',
    });
    expect(badgeOf(r.expiry)).toBe('high');
    expect(problemOf(r)).toBeNull();
  });

  it('does not select any date when several expiry dates are printed', () => {
    const r = review('EXP 10/2027', 'BEST BEFORE 22/12/2027');
    expect(r.expiry.value).toBe('');
    expect(r.expiryOptions.map((o) => o.date)).toEqual(['2027-10-31', '2027-12-22']);
    expect(badgeOf(r.expiry, r.expiryOptions.length > 0)).toBe('verify');
    expect(problemOf(r)).toBe('pickExpiry');
    expect(toResult(r).expiryDate).toBe('');
  });

  it('offers both readings of a day/month date and selects neither', () => {
    const r = review('EXP 05/06/2027');
    expect(r.expiry.value).toBe('');
    expect(r.expiryOptions.map((o) => o.date).sort()).toEqual(['2027-05-06', '2027-06-05']);
    expect(problemOf(r)).toBe('pickExpiry');
  });

  it('prefills but blocks a date read with guessed digits until the user confirms it', () => {
    const r = review('EXP 2O/11/2O26'); // O read for 0; day 20 cannot be a month, so only the digits are in doubt
    expect(r.expiry.value).toBe('2026-11-20');
    expect(badgeOf(r.expiry)).toBe('verify');
    expect(problemOf(r)).toBe('confirm');
    expect(problemOf({ ...r, expiry: confirmField(r.expiry) })).toBeNull();
  });

  it('offers both readings when guessed digits also leave day and month swappable', () => {
    const r = review('EXP 1O/11/2O26');
    expect(r.expiry.value).toBe('');
    expect(r.expiryOptions.map((o) => o.date).sort()).toEqual(['2026-10-11', '2026-11-10']);
  });

  it('reports "not detected" when no expiry is printed, and lists other dates for the user', () => {
    const r = review('Fresh milk', '30/12/2027');
    expect(r.expiry.value).toBe('');
    expect(badgeOf(r.expiry)).toBe('none');
    expect(r.otherDates.map((d) => d.date)).toEqual(['2027-12-30']);
    expect(problemOf(r)).toBeNull(); // the expiry can be entered on the form afterwards
  });

  it('pre-fills a date guessed from the order on the pack, but only after the user confirms it', () => {
    const r = review('MFG 08/2026', '30/12/2027');
    expect(r.expiry.value).toBe('2027-12-30');
    expect(badgeOf(r.expiry)).toBe('verify');
    expect(r.expiry.note).toEqual({ kind: 'order' });
    expect(problemOf(r)).toBe('confirm');
    expect(problemOf({ ...r, expiry: confirmField(r.expiry) })).toBeNull();
  });

  it('explains an expiry calculated from a printed shelf life, and still asks for confirmation', () => {
    const r = review('MFG 22/08/2026', 'Best before 12 months from manufacture');
    expect(r.expiry.value).toBe('2027-08-22');
    expect(r.expiry.note).toEqual({ kind: 'shelfLife', amount: 12, unit: 'months' });
    expect(problemOf(r)).toBe('confirm');
  });

  it('turns a code-like batch guess into a "needs verification" field', () => {
    const r = review('22/08/2026', '22/08/2027', 'B2209A');
    expect(r.batch.value).toBe('B2209A');
    expect(badgeOf(r.batch)).toBe('verify');
  });

  it('copes with nothing readable at all', () => {
    const r = review('@@@', '');
    expect(toResult(r)).toEqual({
      name: '',
      brand: '',
      expiryDate: '',
      manufacturingDate: '',
      batchNumber: '',
    });
    expect(badgeOf(r.batch)).toBe('none');
  });
});

describe('manual corrections', () => {
  it('editing a field makes it the user’s own value and counts as confirming it', () => {
    const r = review('EXP 2O/11/2O26');
    const edited = editField(r.expiry, '2026-11-12');
    expect(edited.value).toBe('2026-11-12');
    expect(badgeOf(edited)).toBe('manual');
    expect(problemOf({ ...r, expiry: edited })).toBeNull();
  });

  it('typing a date where none was detected is accepted without a confirm step', () => {
    const r = review('Fresh milk');
    const typed = editField(r.expiry, '2027-01-31');
    expect(problemOf({ ...r, expiry: typed })).toBeNull();
    expect(toResult({ ...r, expiry: typed }).expiryDate).toBe('2027-01-31');
  });

  it('choosing one of several candidates settles the question', () => {
    const r = review('EXP 10/2027', 'BEST BEFORE 22/12/2027');
    const chosen = chooseOption(r, 'expiry', '2027-12-22');
    expect(chosen.expiry.value).toBe('2027-12-22');
    expect(chosen.expiryOptions).toEqual([]);
    expect(problemOf(chosen)).toBeNull();
  });

  it('assigning an unlabelled month/year date as manufacturing uses the first of the month', () => {
    const r = review('Packed 08/2026');
    const other = { ...r, otherDates: [{ date: '2026-08-31', monthOnly: true, raw: '08/2026' }] };
    const out = assignOtherDate(other as never, 'manufacturing', '2026-08-31');
    expect(out.manufacturing.value).toBe('2026-08-01');
  });

  it('refuses to use a manufacturing date that is after the expiry date', () => {
    const r = review('EXP 22/11/2026', 'MFG 22/12/2026');
    expect(problemOf(r)).toBe('manufacturingAfterExpiry');
  });

  it('trims what the user typed into text fields', () => {
    const r = review('');
    expect(toResult({ ...r, batch: editField(r.batch, '  K2209 ') }).batchNumber).toBe('K2209');
  });
});

describe('applyLookup (barcode lookup combined with the packaging photo)', () => {
  const product = {
    barcode: '3017620422003',
    provider: 'openfoodfacts',
    name: 'Nutella',
    brand: 'Ferrero',
    imageUrl: null,
    packageSize: '400 g',
    category: 'food' as const,
    categoryTags: [],
  };

  it('prefers the product database name and brand over a guess from the packaging text', () => {
    const r = applyLookup(
      buildReview(parsePackaging([{ text: 'Some big logo', top: 1, height: 90 }])),
      product,
    );
    expect(r.name.value).toBe('Nutella');
    expect(r.brand.value).toBe('Ferrero');
    expect(badgeOf(r.name)).toBe('high');
  });

  it('never replaces what the user typed', () => {
    const base = review('');
    const typed = { ...base, name: editField(base.name, 'My jar') };
    const r = applyLookup(typed, product);
    expect(r.name.value).toBe('My jar');
    expect(r.brand.value).toBe('Ferrero');
  });

  it('leaves fields alone when the product has no name or brand', () => {
    const r = applyLookup(review(''), { ...product, name: null, brand: null });
    expect(r.name.value).toBe('');
    expect(r.brand.value).toBe('');
  });

  it('does not touch dates or batch, which a barcode can never supply', () => {
    const base = review('EXP 22/11/2026', 'LOT AB1');
    const r = applyLookup(base, product);
    expect(r.expiry).toEqual(base.expiry);
    expect(r.batch).toEqual(base.batch);
  });
});
