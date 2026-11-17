import type { OcrLine } from '@/domain/expiryScan/types';
import { OcrError } from './types';

interface NativeLine {
  text: string;
  frame?: { top: number; height: number };
}
interface NativeResult {
  blocks?: { lines?: NativeLine[] }[];
}
interface NativeRecognizer {
  recognize(uri: string): Promise<NativeResult>;
}

/**
 * The native module is loaded on first use, so a build without it (Expo Go, a stale dev client) reports
 * "unavailable" instead of crashing the app when the form opens.
 */
function loadNative(): NativeRecognizer {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- deliberate: see the comment above
    const mod = require('@react-native-ml-kit/text-recognition') as { default?: NativeRecognizer };
    if (mod.default) return mod.default;
  } catch {
    // fall through
  }
  throw new OcrError('unavailable');
}

/** Reads printed text from an image file, entirely on this device. Lines come back in reading order. */
export async function recognizeLines(uri: string): Promise<OcrLine[]> {
  const native = loadNative();
  let result: NativeResult;
  try {
    result = await native.recognize(uri);
  } catch (e) {
    const linking = e instanceof Error && /linked/i.test(e.message);
    throw new OcrError(linking ? 'unavailable' : 'failed', e);
  }
  const lines: OcrLine[] = [];
  for (const block of result.blocks ?? []) {
    for (const line of block.lines ?? []) {
      const text = (line.text ?? '').trim();
      if (text === '') continue;
      lines.push({ text, top: line.frame?.top, height: line.frame?.height });
    }
  }
  return lines;
}
