import { parseDateToken, parsePackaging, type OcrLine } from '../expiryScan/parse';

const lines = (...texts: string[]): OcrLine[] => texts.map((text) => ({ text }));
const dates = (c: { date: string }[]) => c.map((x) => x.date);

describe('parsePackaging: the basic EXP / MFG / LOT example', () => {
  const r = parsePackaging(lines('EXP: 12/2027', 'MFG: 12/2026', 'LOT: AB12345'));

  it('reads December 2027 as the expiry (end of month)', () => {
    expect(dates(r.expiry)).toEqual(['2027-12-31']);
    expect(r.expiry[0]).toMatchObject({ monthOnly: true, confidence: 'high', ambiguous: false });
  });
  it('reads December 2026 as the manufacturing date, never as expiry', () => {
    expect(dates(r.manufacturing)).toEqual(['2026-12-01']);
  });
  it('reads the batch number', () => {
    expect(r.batch).toEqual([{ value: 'AB12345', confidence: 'high' }]);
  });
  it('leaves nothing unassigned', () => {
    expect(r.unlabeled).toEqual([]);
  });
});

describe('parsePackaging: printed date formats', () => {
  it.each([
    ['EXP 22/11/2026', '2026-11-22'],
    ['EXP 22-11-2026', '2026-11-22'],
    ['EXP 22.11.2026', '2026-11-22'],
    ['EXP 22 / 11 / 2026', '2026-11-22'],
    ['EXP 2026-11-22', '2026-11-22'],
    ['EXP 22 NOV 2026', '2026-11-22'],
    ['EXP 22NOV26', '2026-11-22'],
    ['EXP NOV 2026', '2026-11-30'],
    ['EXP NOV-26', '2026-11-30'],
    ['EXP 11/2026', '2026-11-30'],
    ['EXP 11-2026', '2026-11-30'],
    ['EXP 02/2028', '2028-02-29'], // leap year
    ['EXP:12/27', '2027-12-31'],
    ['Exp Date : 12 / 2027', '2027-12-31'],
    ['EXP.31.12.2026', '2026-12-31'],
  ])('%s', (text, expected) => {
    expect(dates(parsePackaging(lines(text)).expiry)).toEqual([expected]);
  });

  it('treats an unambiguous day-first date as high confidence', () => {
    expect(parsePackaging(lines('EXP 22/11/2026')).expiry[0]).toMatchObject({
      confidence: 'high',
      ambiguous: false,
      monthOnly: false,
    });
  });
});

describe('parsePackaging: what the OCR engine really returns', () => {
  // Captured from ML Kit on an Android emulator reading a printed test image (slashes came back as pipes).
  const device: OcrLine[] = [
    { text: 'Amul Taaza Toned Milk', top: 253, height: 126 },
    { text: 'MFG: 22|08|2026', top: 639, height: 122 },
    { text: 'EXP: 22/11/2026', top: 879, height: 109 },
    { text: 'LOT: AB12345', top: 1128, height: 99 },
  ];

  it('reads every field from the captured lines', () => {
    const r = parsePackaging(device);
    expect(dates(r.expiry)).toEqual(['2026-11-22']);
    expect(dates(r.manufacturing)).toEqual(['2026-08-22']);
    expect(r.batch[0].value).toBe('AB12345');
    expect(r.name?.value).toBe('Amul Taaza Toned Milk');
  });

  it('asks for verification when a separator had to be guessed', () => {
    const r = parsePackaging(device);
    expect(r.manufacturing[0]).toMatchObject({ confidence: 'verify', ambiguous: true });
    expect(r.expiry[0].confidence).toBe('high');
  });

  it.each(['EXP 22|11|2026', 'EXP 22\\11\\2026', 'EXP 22|11/2026', 'EXP 11|2026'])(
    'accepts | or \\ standing in for a slash: %s',
    (text) => {
      expect(parsePackaging(lines(text)).expiry).toHaveLength(1);
    },
  );
});

describe('parsePackaging: labels', () => {
  it.each([
    'EXP 12/2027',
    'EXP. 12/2027',
    'EXPIRY DATE 12/2027',
    'EXPIRES 12/2027',
    'BB 12/2027',
    'BBE 12/2027',
    'BEST BEFORE 12/2027',
    'BEST BEFORE END 12/2027',
    'Best before: 12/2027',
    'USE BY 12/2027',
    'USE BEFORE 12/2027',
    'CONSUME BEFORE 12/2027',
  ])('%s is an expiry date', (text) => {
    const r = parsePackaging(lines(text));
    expect(dates(r.expiry)).toEqual(['2027-12-31']);
    expect(r.manufacturing).toEqual([]);
  });

  it.each([
    'MFG 12/2026',
    'MFG. 12/2026',
    'MFD 12/2026',
    'MFD: 12/2026',
    'MANUFACTURED ON 12/2026',
    'Manufacturing date 12/2026',
  ])('%s is a manufacturing date', (text) => {
    const r = parsePackaging(lines(text));
    expect(dates(r.manufacturing)).toEqual(['2026-12-01']);
    expect(r.expiry).toEqual([]);
  });

  it.each([
    ['LOT: AB12345', 'AB12345'],
    ['LOT NO. AB12345', 'AB12345'],
    ['LOT#AB12345', 'AB12345'],
    ['BATCH NO: K2209', 'K2209'],
    ['Batch Number K2209', 'K2209'],
    ['B.NO. K2209', 'K2209'],
    ['B. No: K2209', 'K2209'],
    ['BATCH: 2209-A', '2209-A'],
  ])('%s → batch %s', (text, expected) => {
    expect(parsePackaging(lines(text)).batch[0]?.value).toBe(expected);
  });

  it('reads a label and its value on separate lines', () => {
    const r = parsePackaging(lines('EXP', '12/2027', 'MFG', '12/2026', 'LOT', 'AB12345'));
    expect(dates(r.expiry)).toEqual(['2027-12-31']);
    expect(dates(r.manufacturing)).toEqual(['2026-12-01']);
    expect(r.batch[0].value).toBe('AB12345');
  });

  it('reads two labelled dates printed on one line', () => {
    const r = parsePackaging(lines('MFG 08/2026 EXP 11/2026'));
    expect(dates(r.manufacturing)).toEqual(['2026-08-01']);
    expect(dates(r.expiry)).toEqual(['2026-11-30']);
  });

  it('does not mistake words that merely contain a label for a label', () => {
    expect(parsePackaging(lines('LOTION 12/2027')).batch).toEqual([]);
  });
});

describe('parsePackaging: several dates on one pack', () => {
  it('never assumes the latest date is the expiry date', () => {
    const r = parsePackaging(lines('MFG 22/08/2026', 'EXP 22/11/2026', 'PRINTED 30/12/2027'));
    expect(dates(r.expiry)).toEqual(['2026-11-22']);
    expect(dates(r.manufacturing)).toEqual(['2026-08-22']);
  });

  it('keeps every expiry-labelled date as a candidate, in reading order, for the user to pick', () => {
    const r = parsePackaging(lines('EXP 10/2027', 'BEST BEFORE 22/12/2027'));
    expect(dates(r.expiry)).toEqual(['2027-10-31', '2027-12-22']);
  });

  it('does not put a date in two lists', () => {
    const r = parsePackaging(lines('EXP 12/2027', '22/08/2026'));
    expect(dates(r.expiry)).toEqual(['2027-12-31']);
    expect(dates(r.manufacturing)).toEqual(['2026-08-22']); // inferred, see "dates with no label"
    expect(dates(r.unlabeled)).toEqual([]);
  });

  it('puts unlabelled dates only in `unlabeled`, never in expiry', () => {
    const r = parsePackaging(lines('22/11/2026'));
    expect(r.expiry).toEqual([]);
    expect(r.manufacturing).toEqual([]);
    expect(dates(r.unlabeled)).toEqual(['2026-11-22']);
  });

  it('keeps a manufacturing date alone from becoming the expiry', () => {
    const r = parsePackaging(lines('MFG 12/2026'));
    expect(r.expiry).toEqual([]);
    expect(dates(r.manufacturing)).toEqual(['2026-12-01']);
  });
});

describe('parsePackaging: ambiguity is flagged, never resolved silently', () => {
  it('05/06/2027 is read day-first but needs verification', () => {
    const r = parsePackaging(lines('EXP 05/06/2027'));
    expect(r.expiry[0]).toMatchObject({
      date: '2027-06-05',
      ambiguous: true,
      confidence: 'verify',
    });
  });

  it('05/05/2027 cannot be misread, so it is not ambiguous', () => {
    expect(parsePackaging(lines('EXP 05/05/2027')).expiry[0]).toMatchObject({
      ambiguous: false,
      confidence: 'high',
    });
  });

  it('a month-first date (13th or later as the second number) is accepted but flagged', () => {
    const r = parsePackaging(lines('EXP 06/22/2027'));
    expect(r.expiry[0]).toMatchObject({ date: '2027-06-22', confidence: 'verify' });
  });

  it('tolerates O/I/l typed for 0/1 inside a date, but asks for verification', () => {
    const r = parsePackaging(lines('EXP 1O/11/2O26'));
    expect(r.expiry[0]).toMatchObject({ date: '2026-11-10', confidence: 'verify' });
  });

  it('a packed-on date is only a tentative manufacturing date', () => {
    const r = parsePackaging(lines('PKD 08/2026'));
    expect(r.manufacturing[0]).toMatchObject({ date: '2026-08-01', confidence: 'verify' });
  });
});

describe('parsePackaging: missing, invalid and hostile input', () => {
  it('finds no expiry when none is printed', () => {
    const r = parsePackaging(lines('Fresh toned milk', 'Net qty 1 L', 'MRP Rs 62.00'));
    expect(r.expiry).toEqual([]);
    expect(r.unlabeled).toEqual([]);
  });

  it.each([
    'EXP 31/02/2027', // no 31st of February
    'EXP 00/2027',
    'EXP 13/2027',
    'EXP 12/1999',
    'EXP 12/2101',
    'EXP 32/12/2027',
  ])('rejects the impossible date in "%s"', (text) => {
    expect(parsePackaging(lines(text)).expiry).toEqual([]);
  });

  it.each([[''], ['   '], ['@#$%^&*'], ['EXP'], ['LOT'], ['EXP: ----']])(
    'does not crash on %j and returns nothing',
    (text) => {
      const r = parsePackaging(lines(text));
      expect(r.expiry).toEqual([]);
      expect(r.manufacturing).toEqual([]);
      expect(r.batch).toEqual([]);
    },
  );

  it('survives an empty result and very long garbage lines', () => {
    expect(parsePackaging([]).expiry).toEqual([]);
    const long = 'EXP '.repeat(5000) + '1/'.repeat(5000);
    expect(() => parsePackaging(lines(long))).not.toThrow();
  });

  it('does not treat a price as an unlabelled date', () => {
    expect(parsePackaging(lines('MRP 12.50')).unlabeled).toEqual([]);
  });

  it('ignores a batch value that is really another label', () => {
    expect(parsePackaging(lines('LOT EXP 12/2027')).batch).toEqual([]);
  });
});

describe('parsePackaging: product name', () => {
  it('suggests the tallest plain-text line, marked for verification', () => {
    const r = parsePackaging([
      { text: 'Toned Milk', top: 100, height: 60 },
      { text: 'Net Qty 1 L', top: 400, height: 20 },
      { text: 'EXP 12/2027', top: 450, height: 22 },
    ]);
    expect(r.name).toEqual({ value: 'Toned Milk', confidence: 'verify' });
  });

  it('does not guess a name without position data', () => {
    expect(parsePackaging(lines('Toned Milk')).name).toBeNull();
  });

  it('never offers a date, label line or number as the name', () => {
    const r = parsePackaging([
      { text: 'EXP 12/2027', top: 10, height: 90 },
      { text: '12345678', top: 120, height: 80 },
    ]);
    expect(r.name).toBeNull();
  });
});

describe('parseDateToken', () => {
  it('parses a whole token', () => {
    expect(parseDateToken('22/11/2026')?.date).toBe('2026-11-22');
    expect(parseDateToken(' 11/2026 ')).toMatchObject({ date: '2026-11-30', monthOnly: true });
  });
  it('rejects text that is not exactly one date', () => {
    expect(parseDateToken('hello')).toBeNull();
    expect(parseDateToken('EXP 22/11/2026')).toBeNull();
    expect(parseDateToken('')).toBeNull();
  });
  it('maps two-digit years to 20xx', () => {
    expect(parseDateToken('22/11/26')?.date).toBe('2026-11-22');
  });
});

describe('parsePackaging: dates with no label (order on the pack)', () => {
  const inferred = (r: ReturnType<typeof parsePackaging>) => ({
    mfg: dates(r.manufacturing),
    exp: dates(r.expiry),
    rest: dates(r.unlabeled),
  });

  it('reads two unlabelled dates as manufacturing first, expiry second, and asks for verification', () => {
    const r = parsePackaging(lines('22/08/2026', '22/08/2027'));
    expect(inferred(r)).toEqual({ mfg: ['2026-08-22'], exp: ['2027-08-22'], rest: [] });
    expect(r.manufacturing[0]).toMatchObject({ confidence: 'verify', note: 'order' });
    expect(r.expiry[0]).toMatchObject({ confidence: 'verify', note: 'order' });
  });

  it('works for two dates on one line, month/year dates and two-digit years', () => {
    expect(inferred(parsePackaging(lines('22/08/2026   22/08/2027')))).toMatchObject({
      mfg: ['2026-08-22'],
      exp: ['2027-08-22'],
    });
    expect(inferred(parsePackaging(lines('08/2026  08/2027')))).toMatchObject({
      mfg: ['2026-08-01'],
      exp: ['2027-08-31'],
    });
    expect(inferred(parsePackaging(lines('08/25 08/26')))).toMatchObject({
      mfg: ['2025-08-01'],
      exp: ['2026-08-31'],
    });
  });

  it('is not fooled by a price printed between the dates', () => {
    const r = parsePackaging(lines('22/08/2026', 'MRP Rs 12.50', '22/08/2027'));
    expect(inferred(r)).toMatchObject({ mfg: ['2026-08-22'], exp: ['2027-08-22'] });
  });

  it('does not guess when the first date is the later one', () => {
    const r = parsePackaging(lines('22/08/2027', '22/08/2026'));
    expect(inferred(r)).toEqual({ mfg: [], exp: [], rest: ['2027-08-22', '2026-08-22'] });
  });

  it('does not guess among three or more unlabelled dates, or from a single one', () => {
    expect(inferred(parsePackaging(lines('01/01/2026', '01/02/2026', '01/03/2026'))).exp).toEqual(
      [],
    );
    expect(inferred(parsePackaging(lines('22/08/2026')))).toEqual({
      mfg: [],
      exp: [],
      rest: ['2026-08-22'],
    });
  });

  it('completes a pair when only one date has a label', () => {
    const afterMfg = parsePackaging(lines('MFG 22/08/2026', '22/08/2027'));
    expect(inferred(afterMfg)).toMatchObject({ mfg: ['2026-08-22'], exp: ['2027-08-22'] });
    expect(afterMfg.expiry[0]).toMatchObject({ confidence: 'verify', note: 'order' });
    const beforeExp = parsePackaging(lines('22/08/2026', 'EXP 22/08/2027'));
    expect(inferred(beforeExp)).toMatchObject({ mfg: ['2026-08-22'], exp: ['2027-08-22'] });
    expect(beforeExp.expiry[0].note).toBeUndefined(); // the printed one is left as printed
  });

  it('never overrides labelled dates', () => {
    const r = parsePackaging(lines('MFG 22/08/2026', 'EXP 22/11/2026', '30/12/2027'));
    expect(inferred(r)).toEqual({ mfg: ['2026-08-22'], exp: ['2026-11-22'], rest: ['2027-12-30'] });
  });
});

describe('parsePackaging: shelf life printed on the pack', () => {
  const expiryOf = (...texts: string[]) => parsePackaging(lines(...texts)).expiry[0];

  it('adds "best before N months" to the manufacturing date, flagged for verification', () => {
    const e = expiryOf('MFG 22/08/2026', 'Best before 12 months from the date of manufacture');
    expect(e).toMatchObject({
      date: '2027-08-22',
      confidence: 'verify',
      note: 'shelfLife',
      shelfLife: { amount: 12, unit: 'months' },
    });
  });

  it.each([
    ['USE WITHIN 2 YEARS', '2028-08-22'],
    ['BEST BEFORE 18 MONTHS FROM MFG', '2028-02-22'],
    ['SHELF LIFE: 6 MONTHS', '2027-02-22'],
    ['BEST BEFORE 90 DAYS FROM PACKING', '2026-11-20'],
    ['Best before 2 weeks from manufacture', '2026-09-05'],
    ['EXPIRES IN 12 MONTHS', '2027-08-22'],
    ['12 MONTHS FROM THE DATE OF MANUFACTURE', '2027-08-22'],
  ])('%s', (phrase, expected) => {
    expect(expiryOf('MFG 22/08/2026', phrase)?.date).toBe(expected);
  });

  it('finds the phrase even when the OCR splits it over several lines', () => {
    expect(expiryOf('MFG 22/08/2026', 'BEST BEFORE', '12 MONTHS', 'FROM MFG')?.date).toBe(
      '2027-08-22',
    );
  });

  it('works from a packed-on date too', () => {
    expect(expiryOf('PKD 22/08/2026', 'Best before 6 months from packing')?.date).toBe(
      '2027-02-22',
    );
  });

  it('for a month/year manufacturing date takes the earliest possible expiry', () => {
    expect(expiryOf('MFG 08/2026', 'BEST BEFORE 12 MONTHS FROM MFG')?.date).toBe('2027-08-01');
  });

  it('exposes the shelf life even when no manufacturing date was read, and calculates nothing', () => {
    const r = parsePackaging(lines('Best before 12 months from manufacture'));
    expect(r.shelfLife).toEqual({ amount: 12, unit: 'months' });
    expect(r.expiry).toEqual([]);
  });

  it('never overrides a printed expiry date', () => {
    const r = parsePackaging(lines('MFG 22/08/2026', 'EXP 22/11/2026', 'Best before 12 months'));
    expect(dates(r.expiry)).toEqual(['2026-11-22']);
    expect(r.expiry[0].note).toBeUndefined();
  });

  it('does not calculate from several competing manufacturing dates', () => {
    const r = parsePackaging(lines('MFG 22/08/2026', 'MFG 23/08/2026', 'Best before 12 months'));
    expect(r.expiry).toEqual([]);
  });

  it.each([
    'Warranty 12 months',
    'BEST BEFORE 0 MONTHS',
    'BEST BEFORE 99 MONTHS',
    'BEST BEFORE 22/12/2027',
  ])('ignores "%s"', (phrase) => {
    expect(parsePackaging(lines('MFG 22/08/2026', phrase)).shelfLife).toBeNull();
  });
});

describe('parsePackaging: code-like text as a batch number', () => {
  const batchOf = (...texts: string[]) => parsePackaging(lines(...texts)).batch;

  it('takes an unlabelled letter+digit code, flagged for verification', () => {
    expect(batchOf('22/08/2026', '22/08/2027', 'B2209A')).toEqual([
      { value: 'B2209A', confidence: 'verify' },
    ]);
    expect(batchOf('AB12345')).toEqual([{ value: 'AB12345', confidence: 'verify' }]);
  });

  it('prefers a code printed next to the dates', () => {
    expect(batchOf('XYZ123', 'EXP 22/11/2026 B77Q1')[0].value).toBe('B77Q1');
  });

  it('never lets a guess beat a labelled batch number', () => {
    expect(batchOf('LOT: K2209', 'AB12345')).toEqual([{ value: 'K2209', confidence: 'high' }]);
  });

  it.each([
    ['3017620422003'], // barcode
    ['10012345000123'], // FSSAI licence
    ['411001'], // PIN code
    ['500G'],
    ['250ML'],
    ['RS62'],
    ['FSSAI LIC NO 10012345000123'],
    ['PH 1800123456'],
    ['EXP'],
    ['WWW.EXAMPLE.COM'],
  ])('does not mistake %s for a batch number', (text) => {
    expect(batchOf(text)).toEqual([]);
  });
});

describe('parsePackaging: brand from a trademark or a company line', () => {
  const brandOf = (...texts: string[]) => parsePackaging(lines(...texts)).brand;
  const parsedWith = (input: OcrLine[]) => parsePackaging(input);

  it.each([
    ['Amul®', 'Amul'],
    ['AMUL ®', 'AMUL'],
    ['Amul™', 'Amul'],
    ['Amul TM', 'Amul'],
    ['Amul (R)', 'Amul'],
    ['Amul (TM)', 'Amul'],
    ['Amul©', 'Amul'], // OCR often returns © for ®
    ['Nestlé® KitKat', 'Nestlé'],
    ['Cadbury Dairy Milk ®', 'Cadbury Dairy Milk'],
    ['Fresh Amul® butter', 'Amul'],
  ])('%s → brand %s', (text, expected) => {
    expect(brandOf(text)).toEqual({ value: expected, confidence: 'verify' });
  });

  it('joins a symbol that the OCR put on a line of its own to the line above', () => {
    expect(brandOf('Amul', '®')?.value).toBe('Amul');
  });

  it.each([
    ['This is a registered trademark of Ferrero S.p.A.', 'Ferrero S.p.A'],
    ['Trademark of Parle Products Pvt. Ltd., India', 'Parle Products'],
  ])('%s → %s', (text, expected) => {
    expect(brandOf(text)?.value).toBe(expected);
  });

  it('falls back to the company on a marketed-by / manufactured-by line', () => {
    expect(brandOf('Marketed by: Gujarat Co-operative Milk Marketing Federation Ltd')?.value).toBe(
      'Gujarat Co-operative Milk Marketing Federation',
    );
    expect(brandOf('Manufactured by', 'Parle Products Pvt. Ltd.')?.value).toBe('Parle Products');
  });

  it('prefers a trademark over a company name', () => {
    expect(brandOf('Marketed by: Gujarat Co-operative Ltd', 'Amul®')?.value).toBe('Amul');
  });

  it('keeps the logo text out of the product name', () => {
    const r = parsedWith([
      { text: 'AMUL®', top: 10, height: 120 },
      { text: 'Toned Milk', top: 200, height: 60 },
    ]);
    expect(r.brand?.value).toBe('AMUL');
    expect(r.name?.value).toBe('Toned Milk');
  });

  it('has no name when the only big text is the logo', () => {
    const r = parsedWith([{ text: 'AMUL®', top: 10, height: 120 }]);
    expect(r.brand?.value).toBe('AMUL');
    expect(r.name).toBeNull();
  });

  it.each([
    ['Vitamin B12'],
    ['Net weight 500 g'],
    ['Keep refrigerated'],
    ['Rich in R and D'],
    ['®'],
    ['™'],
  ])('does not invent a brand from "%s"', (text) => {
    expect(brandOf(text)).toBeNull();
  });
});
