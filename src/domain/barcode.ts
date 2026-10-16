/** Barcode normalisation and validation for retail GTINs (EAN-13, EAN-8, UPC-A, UPC-E). */

export type ScannerFormat = 'ean13' | 'ean8' | 'upc_a' | 'upc_e';
export const SCANNER_FORMATS: ScannerFormat[] = ['ean13', 'ean8', 'upc_a', 'upc_e'];

/** GTIN mod-10 check: the last digit must make the weighted sum a multiple of 10. */
export function hasValidCheckDigit(digits: string): boolean {
  if (!/^\d+$/.test(digits) || digits.length < 2) return false;
  let sum = 0;
  for (let i = digits.length - 2, w = 3; i >= 0; i--, w = w === 3 ? 1 : 3) {
    sum += Number(digits[i]) * w;
  }
  return (10 - (sum % 10)) % 10 === Number(digits[digits.length - 1]);
}

/** Expands an 8-digit UPC-E code to its 12-digit UPC-A equivalent, or null when it isn't a valid UPC-E. */
export function expandUpcE(code: string): string | null {
  if (!/^[01]\d{7}$/.test(code)) return null;
  const ns = code[0];
  const d = code.slice(1, 7);
  const check = code[7];
  let body: string;
  switch (d[5]) {
    case '0':
    case '1':
    case '2':
      body = ns + d.slice(0, 2) + d[5] + '0000' + d.slice(2, 5);
      break;
    case '3':
      body = ns + d.slice(0, 3) + '00000' + d.slice(3, 5);
      break;
    case '4':
      body = ns + d.slice(0, 4) + '00000' + d[4];
      break;
    default:
      body = ns + d.slice(0, 5) + '0000' + d[5];
  }
  const upcA = body + check;
  return hasValidCheckDigit(upcA) ? upcA : null;
}

export type BarcodeResult =
  { ok: true; code: string } | { ok: false; reason: 'empty' | 'format' | 'check_digit' };

/**
 * Returns the canonical form used as the lookup/cache/storage key:
 * 13 digits for EAN-13 / UPC-A / UPC-E (UPC-A and UPC-E are zero-padded to EAN-13), 8 digits for EAN-8.
 * `format` is the scanner-reported type when known; 8-digit manual input is tried as EAN-8 first, then UPC-E.
 */
export function normalizeBarcode(input: string, format?: string): BarcodeResult {
  const raw = input.replace(/[\s-]/g, '');
  if (raw === '') return { ok: false, reason: 'empty' };
  if (!/^\d+$/.test(raw)) return { ok: false, reason: 'format' };

  if (raw.length === 8) {
    const asEan8 = hasValidCheckDigit(raw);
    const upcA = expandUpcE(raw);
    if (format === 'upc_e') {
      return upcA ? { ok: true, code: '0' + upcA } : { ok: false, reason: 'check_digit' };
    }
    if (asEan8) return { ok: true, code: raw };
    if (upcA && format !== 'ean8') return { ok: true, code: '0' + upcA };
    return { ok: false, reason: 'check_digit' };
  }
  if (raw.length === 12 || raw.length === 13) {
    if (!hasValidCheckDigit(raw)) return { ok: false, reason: 'check_digit' };
    return { ok: true, code: raw.length === 12 ? '0' + raw : raw };
  }
  return { ok: false, reason: 'format' };
}
