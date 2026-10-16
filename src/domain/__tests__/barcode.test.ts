import { expandUpcE, hasValidCheckDigit, normalizeBarcode } from '../barcode';
import { mapOffCategory } from '../offCategory';

describe('check digits', () => {
  it('validates real GTINs', () => {
    expect(hasValidCheckDigit('3017620422003')).toBe(true); // EAN-13
    expect(hasValidCheckDigit('73513537')).toBe(true); // EAN-8
    expect(hasValidCheckDigit('036000291452')).toBe(true); // UPC-A
    expect(hasValidCheckDigit('3017620422004')).toBe(false);
    expect(hasValidCheckDigit('abc')).toBe(false);
  });
});

describe('UPC-E', () => {
  it('expands to the UPC-A equivalent', () => {
    expect(expandUpcE('01234565')).toBe('012345000065');
    expect(expandUpcE('04252614')).toBe('042100005264'); // X6=4 pattern
  });
  it('rejects invalid UPC-E', () => {
    expect(expandUpcE('01234560')).toBeNull(); // wrong check digit
    expect(expandUpcE('21234565')).toBeNull(); // number system must be 0 or 1
  });
});

describe('normalizeBarcode', () => {
  it('keeps valid EAN-13 and EAN-8', () => {
    expect(normalizeBarcode('3017620422003')).toEqual({ ok: true, code: '3017620422003' });
    expect(normalizeBarcode('73513537')).toEqual({ ok: true, code: '73513537' });
  });
  it('pads UPC-A and expands UPC-E to a 13 digit key so one product has one key', () => {
    expect(normalizeBarcode('036000291452')).toEqual({ ok: true, code: '0036000291452' });
    expect(normalizeBarcode('0036000291452')).toEqual({ ok: true, code: '0036000291452' });
    expect(normalizeBarcode('01234565', 'upc_e')).toEqual({ ok: true, code: '0012345000065' });
    expect(normalizeBarcode('012345000065')).toEqual({ ok: true, code: '0012345000065' });
  });
  it('ignores spaces and dashes typed by hand', () => {
    expect(normalizeBarcode(' 301762-0422003 ')).toEqual({ ok: true, code: '3017620422003' });
  });
  it('rejects bad input with a reason', () => {
    expect(normalizeBarcode('')).toEqual({ ok: false, reason: 'empty' });
    expect(normalizeBarcode('   ')).toEqual({ ok: false, reason: 'empty' });
    expect(normalizeBarcode('12ab5678')).toEqual({ ok: false, reason: 'format' });
    expect(normalizeBarcode('12345')).toEqual({ ok: false, reason: 'format' });
    expect(normalizeBarcode('3017620422004')).toEqual({ ok: false, reason: 'check_digit' });
    expect(normalizeBarcode('99999999', 'ean8')).toEqual({ ok: false, reason: 'check_digit' });
  });
});

describe('mapOffCategory', () => {
  it('maps confident food, baby, cleaning and personal care tags', () => {
    expect(mapOffCategory(['en:breakfasts', 'en:spreads'])).toBe('food');
    expect(mapOffCategory(['en:beverages', 'en:baby-foods'])).toBe('baby'); // most specific wins
    expect(mapOffCategory(['en:cleaning-products'])).toBe('cleaning');
    expect(mapOffCategory(['en:cosmetics'])).toBe('personal_care');
    expect(mapOffCategory(['en:dog-foods'])).toBe('pet_food');
    expect(mapOffCategory([], 'petfood')).toBe('pet_food');
    expect(mapOffCategory([], 'beauty')).toBe('personal_care');
  });
  it('never infers medicine from a lookup', () => {
    expect(mapOffCategory(['en:medicines', 'en:drugs'], 'product')).toBe('other');
  });
  it('falls back to Other when unsure', () => {
    expect(mapOffCategory([])).toBe('other');
    expect(mapOffCategory(null)).toBe('other');
    expect(mapOffCategory(['fr:Goûter', 'en:something-unknown'])).toBe('other');
    expect(mapOffCategory(['en:dietary-supplements'])).toBe('other');
  });
});
