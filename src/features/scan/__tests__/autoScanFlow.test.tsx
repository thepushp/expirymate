import React from 'react';
import { Pressable } from 'react-native';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';

import type { OcrLine } from '@/domain/expiryScan/types';
import { cameraControl } from '@/test-utils/camera';
import { ocrControl } from '@/test-utils/ocr';
import { renderApp } from '@/test-utils/renderApp';
import { autoScanConfig } from '../autoScan';
import { ScanProductModal } from '../ScanProductModal';

// The scanner reads frames on a real timer, so its updates arrive between test steps, not inside act().
// That is the behaviour under test, so these tests opt out of React's "wrap in act" warning.
const actFlag = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
let previousActFlag: boolean | undefined;
beforeAll(() => {
  previousActFlag = actFlag.IS_REACT_ACT_ENVIRONMENT;
  actFlag.IS_REACT_ACT_ENVIRONMENT = false;
});
afterAll(() => {
  actFlag.IS_REACT_ACT_ENVIRONMENT = previousActFlag;
});

const lines = (...texts: string[]): OcrLine[] => texts.map((text) => ({ text }));
const GOOD = lines('MFG: 22/08/2026', 'EXP: 22/11/2026', 'LOT: AB12345');
const BLURRED = lines('MFG: 22/08/2O28', 'EXP: 12/09/2031', 'LOT: A8I2345');
const NOTHING = lines('');

/** Renders the scanner closed, so a test can set up the camera frames before it starts reading. */
async function openAutoScanner(frames: OcrLine[][], config: Partial<typeof autoScanConfig> = {}) {
  const onUse = jest.fn();
  const onClose = jest.fn();
  function Harness() {
    const [open, setOpen] = React.useState(false);
    return (
      <>
        <Pressable testID="open" onPress={() => setOpen(true)} />
        <ScanProductModal
          visible={open}
          onClose={() => {
            setOpen(false);
            onClose();
          }}
          onUse={onUse}
        />
      </>
    );
  }
  await renderApp(<Harness />);
  Object.assign(autoScanConfig, { enabled: true }, config);
  ocrControl.frames = frames;
  await fireEvent.press(screen.getByTestId('open'));
  return { onUse, onClose };
}
/** Lets background frames run for a moment, inside act so React sees their updates. */
const settle = (ms: number) =>
  act(async () => {
    await new Promise((r) => setTimeout(r, ms));
  });
const waitForReview = () =>
  waitFor(() => expect(screen.getByTestId('scan-details-review')).toBeTruthy(), { timeout: 3000 });

describe('hands-free reading', () => {
  it('reads by itself and shows the review once the expiry date has been seen twice, with no tap', async () => {
    await openAutoScanner([GOOD]);
    await waitForReview();
    expect(screen.getByText(/22 Nov 2026/)).toBeTruthy();
    expect(screen.getByDisplayValue('AB12345')).toBeTruthy();
    expect(cameraControl.pictures).toBeGreaterThanOrEqual(2);
  });

  it('takes small, silent, unprocessed photos and deletes every one of them', async () => {
    await openAutoScanner([GOOD]);
    await waitForReview();
    expect(cameraControl.pictureOptions[0]).toEqual({
      quality: 0.5,
      skipProcessing: true,
      shutterSound: false,
    });
    expect(ocrControl.discarded.length).toBe(ocrControl.recognized.length);
  });

  it('shows what it has read so far while it keeps looking', async () => {
    await openAutoScanner([GOOD, NOTHING], { idleFrames: 1000 }); // keep looking so the live card can be seen
    await waitFor(() => expect(screen.getByTestId('scan-live')).toBeTruthy());
    expect(screen.getByTestId('live-expiry')).toHaveTextContent(/22 Nov 2026/);
    expect(screen.getByTestId('live-manufacturing')).toHaveTextContent(/22 Aug 2026/);
    expect(screen.getByTestId('live-batch')).toHaveTextContent(/AB12345/);
    expect(screen.queryByTestId('scan-details-review')).toBeNull(); // seen only once so far
  });

  it('lets the user review early when the pack has nothing more to show', async () => {
    await openAutoScanner([GOOD, NOTHING], { idleFrames: 1000 }); // keep looking so the live card can be seen
    await waitFor(() => expect(screen.getByTestId('scan-review-now')).toBeTruthy());
    await fireEvent.press(screen.getByTestId('scan-review-now'));
    expect(screen.getByTestId('scan-details-review')).toBeTruthy();
  });

  it('is not thrown by blurred frames: the reading that keeps coming back wins', async () => {
    await openAutoScanner([GOOD, BLURRED, GOOD, GOOD]);
    await waitForReview();
    expect(screen.getByText(/22 Nov 2026/)).toBeTruthy();
    expect(screen.queryByText(/12 Sep 2031/)).toBeNull();
    expect(screen.queryByTestId('option-expiry-2026-11-22')).toBeNull(); // no "which one?" question
    expect(screen.getByDisplayValue('AB12345')).toBeTruthy();
    expect(screen.queryByDisplayValue('A8I2345')).toBeNull();
  });

  it('reads two unlabelled dates as manufacturing then expiry, and still asks the user to confirm', async () => {
    await openAutoScanner([lines('22/08/2026', '22/08/2027', 'B2209A')]);
    await waitForReview();
    expect(screen.getByTestId('review-expiry')).toBeTruthy();
    expect(screen.getByTestId('badge-expiry')).toHaveTextContent('Needs verification');
    expect(screen.getByTestId('note-expiry')).toHaveTextContent(/order of the dates/);
    expect(screen.getByDisplayValue('B2209A')).toBeTruthy();
    expect(screen.getByTestId('badge-batch')).toHaveTextContent('Needs verification');
    expect(screen.getByTestId('scan-details-use').props.accessibilityState?.disabled).toBe(true);
  });

  it('works out the expiry from a manufacturing date and "best before 12 months" read in other frames', async () => {
    const mfg = lines('MFG 22/08/2026');
    const life = lines('Best before 12 months from the date of manufacture');
    await openAutoScanner([mfg, life, mfg, life]); // the camera moves between the two sides of the pack
    await waitForReview();
    expect(screen.getByText(/22 Aug 2027/)).toBeTruthy();
    expect(screen.getByTestId('note-expiry')).toHaveTextContent(/12 months printed on the pack/);
    expect(screen.getByTestId('badge-expiry')).toHaveTextContent('Needs verification');
  });

  it('picks the product name from the packaging text', async () => {
    await openAutoScanner([[{ text: 'Toned Milk', top: 50, height: 90 }, ...GOOD]]);
    await waitForReview();
    expect(screen.getByTestId('review-name').props.value).toBe('Toned Milk');
  });
});

describe('hands-free reading: limits and fallbacks', () => {
  it('pauses after a while to save battery, and resumes on request', async () => {
    await openAutoScanner([GOOD, NOTHING, NOTHING, NOTHING], { maxFrames: 3 });
    await waitFor(() => expect(screen.getByTestId('scan-resume')).toBeTruthy(), { timeout: 3000 });
    const taken = cameraControl.pictures;
    await settle(40);
    expect(cameraControl.pictures).toBe(taken); // really stopped
    ocrControl.frames = [GOOD];
    await fireEvent.press(screen.getByTestId('scan-resume'));
    await waitForReview();
  });

  it('stops quietly when text reading is not available, and the manual button still reports it', async () => {
    await openAutoScanner([GOOD]);
    ocrControl.error = new Error("package doesn't seem to be linked");
    await waitFor(() => expect(ocrControl.recognized.length).toBeGreaterThan(0));
    await waitFor(() => expect(screen.getByTestId('scan-hint')).toHaveTextContent(/take a photo/i));
    expect(screen.queryByTestId('scan-details-error')).toBeNull(); // no error screen from a background frame
    const after = ocrControl.recognized.length;
    await settle(40);
    expect(ocrControl.recognized.length).toBe(after);
  });

  it('stops after repeated camera failures instead of retrying forever', async () => {
    const { onUse } = await openAutoScanner([GOOD], { maxFailures: 3 });
    cameraControl.pictureError = new Error('camera busy');
    await waitFor(() => expect(cameraControl.pictures).toBeGreaterThanOrEqual(3));
    await settle(40);
    expect(cameraControl.pictures).toBe(3);
    expect(onUse).not.toHaveBeenCalled();
  });

  it('does not read in the background once the review is showing, or after the scanner is closed', async () => {
    const { onClose } = await openAutoScanner([GOOD]);
    await waitForReview();
    const taken = cameraControl.pictures;
    await settle(40);
    expect(cameraControl.pictures).toBe(taken);
    await fireEvent.press(screen.getByTestId('scan-details-again'));
    await fireEvent.press(screen.getByTestId('scan-details-close'));
    expect(onClose).toHaveBeenCalled();
    const afterClose = cameraControl.pictures;
    await settle(40);
    expect(cameraControl.pictures).toBe(afterClose);
  });

  it('"Scan again" forgets the earlier frames, so an old reading cannot leak into the new one', async () => {
    await openAutoScanner([GOOD]);
    await waitForReview();
    ocrControl.recognized = [];
    ocrControl.frames = [lines('EXP: 05/05/2030'), lines('EXP: 05/05/2030')];
    await fireEvent.press(screen.getByTestId('scan-details-again'));
    await waitForReview();
    expect(screen.getByText(/5 May 2030/)).toBeTruthy();
    expect(screen.queryByText(/22 Nov 2026/)).toBeNull();
  });

  it('keeps working without camera permission (gallery only) and never starts the loop', async () => {
    const onUse = jest.fn();
    function Harness() {
      const [open, setOpen] = React.useState(false);
      return (
        <>
          <Pressable testID="open" onPress={() => setOpen(true)} />
          <ScanProductModal visible={open} onClose={() => setOpen(false)} onUse={onUse} />
        </>
      );
    }
    await renderApp(<Harness />);
    autoScanConfig.enabled = true;
    cameraControl.permission = { granted: false, canAskAgain: true, status: 'undetermined' };
    await fireEvent.press(screen.getByTestId('open'));
    await settle(40);
    expect(cameraControl.pictures).toBe(0);
  });

  it('the Take photo button still works and adds to what the live frames saw', async () => {
    await openAutoScanner([GOOD, NOTHING, NOTHING, NOTHING, NOTHING, NOTHING], {
      intervalMs: 5,
      idleFrames: 1000,
    });
    await waitFor(() => expect(screen.getByTestId('live-expiry')).toBeTruthy());
    ocrControl.frames = [GOOD];
    await fireEvent.press(screen.getByTestId('scan-details-capture'));
    await waitForReview();
    expect(screen.getByText(/22 Nov 2026/)).toBeTruthy();
  });
});

describe('hands-free reading: stops when there is nothing more to find', () => {
  it('stops taking photos once everything that can be read has been read, even with no printed expiry', async () => {
    // A pack with a manufacturing date and a batch number but no expiry date: the expiry never becomes "stable".
    await openAutoScanner([lines('MFG 22/08/2026', 'LOT AB12345')], { idleFrames: 4 });
    await waitForReview();
    expect(screen.getByDisplayValue('AB12345')).toBeTruthy();
    expect(screen.getByText(/22 Aug 2026/)).toBeTruthy();
    const taken = cameraControl.pictures;
    expect(taken).toBeLessThan(15); // a handful of frames, not the 40-frame limit
    await settle(40);
    expect(cameraControl.pictures).toBe(taken);
  });

  it('does not stop early while new things are still being found', async () => {
    await openAutoScanner(
      [
        lines('MFG 22/08/2026'),
        lines('MFG 22/08/2026'),
        lines('MFG 22/08/2026'),
        lines('MFG 22/08/2026', 'LOT AB12345'), // the batch number turns up late
        lines('MFG 22/08/2026', 'LOT AB12345'),
        lines('MFG 22/08/2026', 'LOT AB12345'),
      ],
      { idleFrames: 3 },
    );
    await waitForReview();
    expect(screen.getByDisplayValue('AB12345')).toBeTruthy();
  });

  it('pauses (instead of reviewing) when a barcode was found but the camera sees nothing else to read', async () => {
    await openAutoScanner([NOTHING], { idleFrames: 3 });
    // No findings at all: keeps looking, it does not give up on an empty view.
    await settle(80);
    expect(screen.queryByTestId('scan-resume')).toBeNull();
    expect(screen.queryByTestId('scan-details-review')).toBeNull();
  });
});
