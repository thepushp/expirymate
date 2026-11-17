import { cameraControl } from '@/test-utils/camera';
import { ocrControl } from '@/test-utils/ocr';
import { OcrError, readPackaging } from '..';
import { recognizeLines } from '../mlkitOcr';

beforeEach(() => {
  ocrControl.reset();
  cameraControl.reset();
});

describe('recognizeLines', () => {
  it('flattens blocks into lines with their position and drops empty text', async () => {
    ocrControl.lines = [
      { text: 'Toned Milk', top: 100, height: 60 },
      { text: '   ' },
      { text: 'EXP 12/2027', top: 400, height: 22 },
    ];
    expect(await recognizeLines('file:///cache/a.jpg')).toEqual([
      { text: 'Toned Milk', top: 100, height: 60 },
      { text: 'EXP 12/2027', top: 400, height: 22 },
    ]);
  });

  it('reports a native failure as OcrError("failed")', async () => {
    ocrControl.error = new Error('model crashed');
    await expect(recognizeLines('file:///cache/a.jpg')).rejects.toMatchObject({
      name: 'OcrError',
      reason: 'failed',
    });
  });

  it('reports a missing native module as OcrError("unavailable"), not a crash', async () => {
    ocrControl.error = new Error(
      "The package '@react-native-ml-kit/text-recognition' doesn't seem to be linked.",
    );
    const err = await recognizeLines('file:///cache/a.jpg').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(OcrError);
    expect((err as OcrError).reason).toBe('unavailable');
  });
});

describe('readPackaging: privacy', () => {
  it('deletes the temporary picture after a successful read', async () => {
    ocrControl.lines = [{ text: 'EXP 12/2027' }];
    await readPackaging('file:///cache/a.jpg', { findBarcode: false });
    expect(ocrControl.recognized).toEqual(['file:///cache/a.jpg']);
    expect(ocrControl.discarded).toEqual(['file:///cache/a.jpg']);
  });

  it('deletes the temporary picture even when reading fails', async () => {
    ocrControl.error = new Error('boom');
    await expect(
      readPackaging('file:///cache/b.jpg', { findBarcode: false }),
    ).rejects.toBeInstanceOf(OcrError);
    expect(ocrControl.discarded).toEqual(['file:///cache/b.jpg']);
  });
});

describe('readPackaging: barcode in the same photo', () => {
  it('returns text and a barcode from one photo, and deletes it afterwards', async () => {
    ocrControl.lines = [{ text: 'EXP 12/2027' }];
    cameraControl.photoBarcodes = [{ data: '3017620422003', type: 'ean13' }];
    const read = await readPackaging('file:///cache/c.jpg', { findBarcode: true });
    expect(read.lines).toEqual([{ text: 'EXP 12/2027', top: undefined, height: undefined }]);
    expect(read.barcode).toEqual({ data: '3017620422003', type: 'ean13' });
    expect(ocrControl.discarded).toEqual(['file:///cache/c.jpg']);
  });

  it('does not look for a barcode when one is already known', async () => {
    cameraControl.photoBarcodes = [{ data: '3017620422003', type: 'ean13' }];
    const read = await readPackaging('file:///cache/d.jpg', { findBarcode: false });
    expect(read.barcode).toBeNull();
    expect(cameraControl.photoScans).toEqual([]);
  });

  it('treats a failed barcode search as "no barcode" and still reads the text', async () => {
    ocrControl.lines = [{ text: 'EXP 12/2027' }];
    cameraControl.photoBarcodeError = new Error('no scanner');
    const read = await readPackaging('file:///cache/e.jpg', { findBarcode: true });
    expect(read.barcode).toBeNull();
    expect(read.lines).toHaveLength(1);
  });
});
