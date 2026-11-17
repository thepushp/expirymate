import type { OcrLine } from '@/domain/expiryScan/types';

/** Controllable stand-ins for the native text recogniser, the image picker and temp-file cleanup. */
export const ocrControl = {
  lines: [] as OcrLine[],
  /** Per-frame results for live scanning: call N gets `frames[N]`, and the last one repeats. */
  frames: [] as OcrLine[][],
  /** When set, `recognize` rejects with this error. */
  error: null as Error | null,
  /** Resolves recognition only when released, so tests can observe the loading state. */
  hold: null as Promise<void> | null,
  recognized: [] as string[],
  discarded: [] as string[],
  picker: { canceled: false, uri: 'file:///cache/ImagePicker/picked.jpg' } as {
    canceled: boolean;
    uri: string;
  },
  pickerCalls: 0,
  reset() {
    ocrControl.lines = [];
    ocrControl.frames = [];
    ocrControl.error = null;
    ocrControl.hold = null;
    ocrControl.recognized = [];
    ocrControl.discarded = [];
    ocrControl.picker = { canceled: false, uri: 'file:///cache/ImagePicker/picked.jpg' };
    ocrControl.pickerCalls = 0;
  },
};

export const mlKitMock = {
  __esModule: true,
  default: {
    recognize: async (uri: string) => {
      ocrControl.recognized.push(uri);
      if (ocrControl.hold) await ocrControl.hold;
      if (ocrControl.error) throw ocrControl.error;
      const lines = ocrControl.frames.length
        ? ocrControl.frames[
            Math.min(ocrControl.recognized.length - 1, ocrControl.frames.length - 1)
          ]
        : ocrControl.lines;
      return {
        text: lines.map((l) => l.text).join('\n'),
        blocks: lines.map((l) => ({
          text: l.text,
          lines: [
            {
              text: l.text,
              frame: l.top === undefined ? undefined : { top: l.top, height: l.height },
            },
          ],
        })),
      };
    },
  },
};

export const imagePickerMock = {
  launchImageLibraryAsync: async () => {
    ocrControl.pickerCalls++;
    return ocrControl.picker.canceled
      ? { canceled: true, assets: null }
      : { canceled: false, assets: [{ uri: ocrControl.picker.uri }] };
  },
};

export const tempImageMock = {
  discardTempImage: (uri: string) => {
    ocrControl.discarded.push(uri);
  },
};
