import {
  addFrame,
  createAccumulator,
  isStable,
  mergeFrames,
  resolveFrames,
} from '../expiryScan/accumulate';
import { parseFrame } from '../expiryScan/parse';
import type { OcrLine } from '../expiryScan/types';

const frame = (...texts: string[]) => parseFrame(texts.map((text): OcrLine => ({ text })));
const dates = (c: { date: string }[]) => c.map((x) => x.date);

function accumulate(...frames: ReturnType<typeof frame>[]) {
  const acc = createAccumulator();
  for (const f of frames) addFrame(acc, f);
  return acc;
}

const good = () => frame('MFG: 22/08/2026', 'EXP: 22/11/2026', 'LOT: AB12345');

describe('accumulating several camera frames', () => {
  it('counts how many frames agreed on each reading', () => {
    const r = mergeFrames(accumulate(good(), good(), good()));
    expect(r.expiry[0]).toMatchObject({ date: '2026-11-22', votes: 3 });
    expect(r.manufacturing[0].votes).toBe(3);
    expect(r.batch[0]).toMatchObject({ value: 'AB12345', votes: 3 });
  });

  it('is stable only once the expiry date was read in two frames', () => {
    expect(isStable(resolveFrames(accumulate(good())))).toBe(false);
    expect(isStable(resolveFrames(accumulate(good(), good())))).toBe(true);
    expect(isStable(resolveFrames(accumulate()))).toBe(false);
  });

  it('survives frames with nothing in them', () => {
    const r = resolveFrames(accumulate(good(), frame(''), frame('@@@'), good()));
    expect(dates(r.expiry)).toEqual(['2026-11-22']);
    expect(isStable(r)).toBe(true);
  });
});

describe('blurred frames', () => {
  const blurred = () => frame('MFG: 22/08/2O28', 'EXP: 12/09/2031', 'LOT: A8I2345');

  it('drops one-off readings once the real value has repeated', () => {
    const r = resolveFrames(accumulate(good(), blurred(), good(), good()));
    expect(dates(r.expiry)).toEqual(['2026-11-22']);
    expect(dates(r.manufacturing)).toEqual(['2026-08-22']);
    expect(r.batch.map((b) => b.value)).toEqual(['AB12345']);
  });

  it('keeps both readings while it is too early to tell which is right', () => {
    const r = resolveFrames(accumulate(good(), blurred()));
    expect(dates(r.expiry).sort()).toEqual(['2026-11-22', '2031-09-12']);
    expect(isStable(r)).toBe(false);
  });

  it('keeps single readings when nothing ever repeated', () => {
    const r = resolveFrames(accumulate(frame('EXP 22/11/2026'), frame(''), frame('')));
    expect(dates(r.expiry)).toEqual(['2026-11-22']);
  });

  it('orders readings by how many frames agreed', () => {
    const r = resolveFrames(accumulate(blurred(), good(), good(), good()));
    expect(r.expiry[0].date).toBe('2026-11-22');
  });
});

describe('combining what different frames saw', () => {
  it('calculates the expiry from a manufacturing date and a shelf life seen in different frames', () => {
    const r = resolveFrames(
      accumulate(frame('MFG 22/08/2026'), frame('Best before 12 months from manufacture')),
    );
    expect(r.expiry[0]).toMatchObject({ date: '2027-08-22', note: 'shelfLife' });
    expect(isStable(r)).toBe(false); // each was seen once
    const again = resolveFrames(
      accumulate(
        frame('MFG 22/08/2026'),
        frame('Best before 12 months from manufacture'),
        frame('MFG 22/08/2026'),
        frame('Best before 12 months from manufacture'),
      ),
    );
    expect(isStable(again)).toBe(true);
  });

  it('treats a pair of unlabelled dates seen twice as stable, and keeps the "guessed" note', () => {
    const r = resolveFrames(
      accumulate(frame('22/08/2026', '22/08/2027'), frame('22/08/2026', '22/08/2027')),
    );
    expect(r.expiry[0]).toMatchObject({ date: '2027-08-22', note: 'order', votes: 2 });
    expect(isStable(r)).toBe(true);
  });

  it('prefers the printed reading when another frame only guessed the same date', () => {
    const r = resolveFrames(accumulate(frame('22/08/2026', '22/08/2027'), frame('EXP 22/08/2027')));
    expect(r.expiry[0].date).toBe('2027-08-22');
    expect(r.expiry[0].note).toBeUndefined();
    expect(r.expiry[0].votes).toBe(2);
  });

  it('does not list a date as "other" once any frame placed it', () => {
    const r = resolveFrames(accumulate(frame('EXP 22/11/2026'), frame('22/11/2026')));
    expect(r.unlabeled).toEqual([]);
  });

  it('picks the product name most frames agreed on', () => {
    const named = (name: string): OcrLine[] => [{ text: name, top: 10, height: 80 }];
    const acc = createAccumulator();
    addFrame(acc, parseFrame(named('Toned Milk')));
    addFrame(acc, parseFrame(named('T0ned Mi1k')));
    addFrame(acc, parseFrame(named('Toned Milk')));
    expect(mergeFrames(acc).name?.value).toBe('Toned Milk');
  });

  it('adds up votes for a guessed batch code', () => {
    const r = resolveFrames(
      accumulate(frame('22/08/2026', 'B2209A'), frame('22/08/2026', 'B2209A')),
    );
    expect(r.batch).toEqual([{ value: 'B2209A', confidence: 'verify', votes: 2 }]);
  });
});
