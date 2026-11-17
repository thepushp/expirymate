import { scanFromURLAsync } from 'expo-camera';

import { SCANNER_FORMATS } from '@/domain/barcode';
import type { OcrLine } from '@/domain/expiryScan/types';
import { recognizeLines } from './mlkitOcr';
import { discardTempImage } from './tempImage';

export { OcrError, type OcrFailure } from './types';

export interface PackagingRead {
  lines: OcrLine[];
  /** A retail barcode found in the same photo, if the caller asked for one. */
  barcode: { data: string; type: string } | null;
}

/**
 * A barcode in a still photo. This is a bonus: expo-camera reads only QR codes from stills on iOS, and on Android
 * the barcode must fill most of the picture. The live preview is the dependable path, so failure becomes "none".
 */
async function findBarcode(uri: string): Promise<PackagingRead['barcode']> {
  try {
    const found = await scanFromURLAsync(uri, SCANNER_FORMATS);
    const first = found[0];
    return first ? { data: first.data, type: first.type } : null;
  } catch {
    return null;
  }
}

/**
 * Reads the text (and optionally a barcode) from one packaging photo, entirely on this device, then deletes
 * the temporary picture whether or not reading succeeded.
 */
export async function readPackaging(
  uri: string,
  options: { findBarcode: boolean },
): Promise<PackagingRead> {
  try {
    const barcode = options.findBarcode ? await findBarcode(uri) : null;
    return { lines: await recognizeLines(uri), barcode };
  } finally {
    discardTempImage(uri);
  }
}

export { discardTempImage };
