import React from 'react';
import { Pressable } from 'react-native';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';

import { cameraControl } from '@/test-utils/camera';
import { ocrControl } from '@/test-utils/ocr';
import { renderApp } from '@/test-utils/renderApp';
import { pickerControl } from '@/test-utils/router';
import { ScanProductModal } from '../ScanProductModal';

const SAMPLE = [
  { text: 'Toned Milk', top: 100, height: 60 },
  { text: 'MFG: 22/08/2026', top: 400, height: 22 },
  { text: 'EXP: 22/11/2026', top: 440, height: 22 },
  { text: 'LOT: AB12345', top: 480, height: 22 },
];

async function open() {
  const onUse = jest.fn();
  const onClose = jest.fn();
  await renderApp(<ScanProductModal visible onClose={onClose} onUse={onUse} />);
  return { onUse, onClose };
}
async function capture() {
  await fireEvent.press(screen.getByTestId('scan-details-capture'));
  await waitFor(() => expect(screen.getByTestId('scan-details-review')).toBeTruthy());
}

describe('Scan expiry details: capture and review', () => {
  it('reads a photo, shows what it found with confidence labels, and hands back the details', async () => {
    const { onUse } = await open();
    ocrControl.lines = SAMPLE;
    await capture();

    expect(screen.getByDisplayValue('Toned Milk')).toBeTruthy();
    expect(screen.getByDisplayValue('AB12345')).toBeTruthy();
    expect(screen.getByText(/22 Nov 2026/)).toBeTruthy();
    expect(screen.getByText(/22 Aug 2026/)).toBeTruthy();
    expect(screen.getByTestId('badge-expiry')).toHaveTextContent('High confidence');
    expect(screen.getByTestId('badge-manufacturing')).toHaveTextContent('High confidence');
    expect(screen.getByTestId('badge-name')).toHaveTextContent('Needs verification');
    expect(screen.getByTestId('badge-brand')).toHaveTextContent('Not detected');

    await fireEvent.press(screen.getByTestId('scan-details-use'));
    expect(onUse).toHaveBeenCalledWith({
      details: {
        name: 'Toned Milk',
        brand: '',
        expiryDate: '2026-11-22',
        manufacturingDate: '2026-08-22',
        batchNumber: 'AB12345',
      },
      barcode: null,
      product: null,
    });
  });

  it('shows a loading state while the picture is being read', async () => {
    await open();
    let release!: () => void;
    ocrControl.hold = new Promise<void>((r) => (release = r));
    ocrControl.lines = SAMPLE;
    await fireEvent.press(screen.getByTestId('scan-details-capture'));
    expect(screen.getByTestId('scan-details-reading')).toBeTruthy();
    release();
    await waitFor(() => expect(screen.getByTestId('scan-details-review')).toBeTruthy());
  });

  it('deletes the photo after reading and keeps nothing', async () => {
    await open();
    ocrControl.lines = SAMPLE;
    await capture();
    expect(ocrControl.recognized).toEqual([cameraControl.pictureUri]);
    expect(ocrControl.discarded).toEqual([cameraControl.pictureUri]);
  });

  it('lets the user edit any value before using it', async () => {
    const { onUse } = await open();
    ocrControl.lines = SAMPLE;
    await capture();
    await fireEvent.changeText(screen.getByTestId('review-name'), 'Amul Taaza');
    await fireEvent.changeText(screen.getByTestId('review-brand'), 'Amul');
    await fireEvent.changeText(screen.getByTestId('review-batch'), 'K2209');
    await fireEvent.press(screen.getByTestId('review-expiry-field'));
    pickerControl.next = new Date(2026, 11, 5, 12, 0, 0);
    await fireEvent.press(screen.getAllByTestId('date-picker-stub')[0]);
    expect(screen.getByTestId('badge-expiry')).toHaveTextContent('Entered by you');
    await fireEvent.press(screen.getByTestId('scan-details-use'));
    expect(onUse).toHaveBeenCalledWith({
      details: {
        name: 'Amul Taaza',
        brand: 'Amul',
        expiryDate: '2026-12-05',
        manufacturingDate: '2026-08-22',
        batchNumber: 'K2209',
      },
      barcode: null,
      product: null,
    });
  });

  it('"Scan again" goes back to the camera', async () => {
    await open();
    ocrControl.lines = SAMPLE;
    await capture();
    await fireEvent.press(screen.getByTestId('scan-details-again'));
    expect(screen.getByTestId('scan-details-capture')).toBeTruthy();
    expect(screen.getByTestId('camera-view')).toBeTruthy();
  });
});

describe('Scan expiry details: dates that need the user', () => {
  it('asks which date is the expiry when several are printed, and will not continue until chosen', async () => {
    const { onUse } = await open();
    ocrControl.lines = [{ text: 'EXP 10/2027' }, { text: 'BEST BEFORE 22/12/2027' }];
    await capture();

    expect(screen.getByText(/Which is the expiry date/)).toBeTruthy();
    expect(screen.getByTestId('badge-expiry')).toHaveTextContent('Needs verification');
    expect(screen.getByTestId('scan-details-use').props.accessibilityState?.disabled).toBe(true);
    expect(screen.getByText('Choose the expiry date to continue.')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('scan-details-use'));
    expect(onUse).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByTestId('option-expiry-2027-12-22'));
    await fireEvent.press(screen.getByTestId('scan-details-use'));
    expect(onUse).toHaveBeenCalledWith(
      expect.objectContaining({ details: expect.objectContaining({ expiryDate: '2027-12-22' }) }),
    );
  });

  it('offers both readings of 05/06/2027 instead of guessing', async () => {
    await open();
    ocrControl.lines = [{ text: 'EXP 05/06/2027' }];
    await capture();
    expect(screen.getByTestId('option-expiry-2027-06-05')).toBeTruthy();
    expect(screen.getByTestId('option-expiry-2027-05-06')).toBeTruthy();
  });

  it('keeps a manufacturing date from being used as the expiry', async () => {
    const { onUse } = await open();
    ocrControl.lines = [{ text: 'MFG 22/08/2026' }];
    await capture();
    expect(screen.getByTestId('badge-expiry')).toHaveTextContent('Not detected');
    await fireEvent.press(screen.getByTestId('scan-details-use'));
    expect(onUse).toHaveBeenCalledWith(
      expect.objectContaining({
        details: expect.objectContaining({ expiryDate: '', manufacturingDate: '2026-08-22' }),
      }),
    );
  });

  it('lets the user assign an unlabelled date, as expiry or manufacturing', async () => {
    const { onUse } = await open();
    ocrControl.lines = [{ text: '30/12/2027' }];
    await capture();
    expect(screen.getByTestId('review-other-dates')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('other-expiry-2027-12-30'));
    await fireEvent.press(screen.getByTestId('scan-details-use'));
    expect(onUse).toHaveBeenCalledWith(
      expect.objectContaining({ details: expect.objectContaining({ expiryDate: '2027-12-30' }) }),
    );
  });

  it('blocks a manufacturing date later than the expiry date', async () => {
    await open();
    ocrControl.lines = [{ text: 'EXP 22/11/2026' }, { text: 'MFG 22/12/2026' }];
    await capture();
    expect(screen.getByText(/manufacturing date is after the expiry date/i)).toBeTruthy();
    expect(screen.getByTestId('scan-details-use').props.accessibilityState?.disabled).toBe(true);
  });
});

describe('Scan expiry details: nothing readable, failures and permissions', () => {
  it('says so when no text is found and lets the user type the details', async () => {
    const { onUse } = await open();
    ocrControl.lines = [];
    await capture();
    expect(screen.getByText(/Nothing could be read/)).toBeTruthy();
    expect(screen.getByTestId('badge-expiry')).toHaveTextContent('Not detected');
    await fireEvent.changeText(screen.getByTestId('review-name'), 'Honey');
    await fireEvent.press(screen.getByTestId('scan-details-use'));
    expect(onUse).toHaveBeenCalledWith(
      expect.objectContaining({ details: expect.objectContaining({ name: 'Honey' }) }),
    );
  });

  it('explains a reading failure, still deletes the photo, and offers retry and manual entry', async () => {
    const { onClose } = await open();
    ocrControl.error = new Error('boom');
    await fireEvent.press(screen.getByTestId('scan-details-capture'));
    await waitFor(() => expect(screen.getByTestId('scan-details-error')).toBeTruthy());
    expect(ocrControl.discarded).toEqual([cameraControl.pictureUri]);
    await fireEvent.press(screen.getByTestId('scan-details-retry'));
    expect(screen.getByTestId('scan-details-capture')).toBeTruthy();

    ocrControl.error = new Error('boom');
    await fireEvent.press(screen.getByTestId('scan-details-capture'));
    await waitFor(() => expect(screen.getByTestId('scan-details-error')).toBeTruthy());
    await fireEvent.press(screen.getByTestId('scan-details-manual'));
    expect(onClose).toHaveBeenCalled();
  });

  it('reports a camera that cannot take the photo', async () => {
    await open();
    cameraControl.pictureError = new Error('no camera');
    await fireEvent.press(screen.getByTestId('scan-details-capture'));
    await waitFor(() => expect(screen.getByTestId('scan-details-error')).toBeTruthy());
    expect(screen.getByText(/camera couldn't take the photo/i)).toBeTruthy();
    expect(ocrControl.recognized).toEqual([]);
  });

  it('with the native reader missing, says so plainly and offers only manual entry', async () => {
    await open();
    ocrControl.error = new Error("package doesn't seem to be linked");
    await fireEvent.press(screen.getByTestId('scan-details-capture'));
    await waitFor(() => expect(screen.getByTestId('scan-details-error')).toBeTruthy());
    expect(screen.getByText(/isn't available in this version/i)).toBeTruthy();
    expect(screen.queryByTestId('scan-details-retry')).toBeNull();
  });

  it('reads a photo chosen from the gallery the same way', async () => {
    await open();
    ocrControl.lines = SAMPLE;
    await fireEvent.press(screen.getByTestId('scan-details-gallery'));
    await waitFor(() => expect(screen.getByTestId('scan-details-review')).toBeTruthy());
    expect(ocrControl.pickerCalls).toBe(1);
    expect(ocrControl.recognized).toEqual([ocrControl.picker.uri]);
    expect(ocrControl.discarded).toEqual([ocrControl.picker.uri]);
    expect(screen.getByDisplayValue('AB12345')).toBeTruthy();
  });

  it('stays on the camera when the gallery is cancelled', async () => {
    await open();
    ocrControl.picker.canceled = true;
    await fireEvent.press(screen.getByTestId('scan-details-gallery'));
    expect(ocrControl.recognized).toEqual([]);
    expect(screen.getByTestId('scan-details-capture')).toBeTruthy();
  });

  it('without camera permission, explains why, asks only on tap, and still allows the gallery', async () => {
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
    cameraControl.permission = { granted: false, canAskAgain: true, status: 'undetermined' };
    await fireEvent.press(screen.getByTestId('open'));
    expect(screen.getByText(/uses the camera to read the printed date/)).toBeTruthy();
    expect(screen.queryByTestId('camera-view')).toBeNull();
    expect(screen.queryByTestId('scan-details-capture')).toBeNull();
    expect(cameraControl.requestCalls).toBe(0);

    ocrControl.lines = SAMPLE;
    await fireEvent.press(screen.getByTestId('scan-details-gallery'));
    await waitFor(() => expect(screen.getByTestId('scan-details-review')).toBeTruthy());
  });

  it('when permission is blocked, offers phone settings', async () => {
    function Harness() {
      const [open, setOpen] = React.useState(false);
      return (
        <>
          <Pressable testID="open" onPress={() => setOpen(true)} />
          <ScanProductModal visible={open} onClose={() => setOpen(false)} onUse={jest.fn()} />
        </>
      );
    }
    await renderApp(<Harness />);
    cameraControl.permission = { granted: false, canAskAgain: false, status: 'denied' };
    await fireEvent.press(screen.getByTestId('open'));
    expect(screen.getByText(/Camera access is blocked/)).toBeTruthy();
    expect(screen.getByText('Open phone settings')).toBeTruthy();
  });
});

describe('Back button inside the scanner', () => {
  const pressBack = () =>
    act(async () => {
      screen.getByTestId('scan-modal').props.onRequestClose();
    });

  it('steps from the review back to the camera, and only then closes the scanner', async () => {
    const { onClose } = await open();
    ocrControl.lines = SAMPLE;
    await capture();
    await pressBack();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByTestId('scan-details-capture')).toBeTruthy();
    await pressBack();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closes straight away from the camera view', async () => {
    const { onClose } = await open();
    await pressBack();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closes from the error screen', async () => {
    const { onClose } = await open();
    ocrControl.error = new Error('boom');
    await fireEvent.press(screen.getByTestId('scan-details-capture'));
    await waitFor(() => expect(screen.getByTestId('scan-details-error')).toBeTruthy());
    await pressBack();
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
