import React from 'react';
import { Alert, Linking } from 'react-native';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';

import { makeProduct } from '@/test-utils/fixtures';
import { cameraControl } from '@/test-utils/camera';
import { createFakeProvider } from '@/test-utils/fakeProvider';
import { ocrControl } from '@/test-utils/ocr';
import { mockRouter, pickerControl } from '@/test-utils/router';
import { renderApp } from '@/test-utils/renderApp';
import { ProductForm } from '@/features/products/ProductForm';
import type { OcrLine } from '@/domain/expiryScan/types';
import type { ProductMetadata, ProviderResult } from '@/services/lookup/types';

afterEach(() => jest.restoreAllMocks());

const CODE = '3017620422003';
const nutella: ProductMetadata = {
  barcode: CODE,
  provider: 'openfoodfacts',
  name: 'Nutella',
  brand: 'Ferrero',
  imageUrl: null,
  packageSize: '400 g',
  category: 'food',
  categoryTags: ['en:spreads'],
};
const found: ProviderResult = { status: 'found', product: nutella };

async function openScanner() {
  await fireEvent.press(screen.getByTestId('scan-product'));
}
/** The manual barcode field lives under a quiet "Type the barcode instead" header. */
async function openManualEntry() {
  await fireEvent.press(screen.getByTestId('manual-barcode-toggle'));
}
async function scan(code = CODE, type = 'ean13') {
  await act(async () => {
    cameraControl.scan(code, type);
  });
}
async function pickExpiry(date: Date) {
  pickerControl.next = date;
  if (!screen.queryByTestId('date-picker-stub'))
    await fireEvent.press(screen.getByTestId('expiry-date-field'));
  await fireEvent.press(screen.getAllByTestId('date-picker-stub')[0]);
}

describe('scanner: camera permission', () => {
  it('does not touch the camera until the user opens the scanner', async () => {
    await renderApp(<ProductForm />);
    expect(screen.queryByTestId('camera-view')).toBeNull();
    expect(cameraControl.requestCalls).toBe(0);
  });

  it('explains why the camera is needed and only asks when the user taps Allow camera', async () => {
    cameraControl.permission = { granted: false, canAskAgain: true, status: 'undetermined' };
    await renderApp(<ProductForm />);
    cameraControl.permission = { granted: false, canAskAgain: true, status: 'undetermined' };
    await openScanner();
    expect(screen.getByText(/uses the camera to read the printed date/)).toBeTruthy();
    expect(screen.queryByTestId('camera-view')).toBeNull();
    expect(cameraControl.requestCalls).toBe(0);
    await fireEvent.press(screen.getByText('Allow camera'));
    expect(cameraControl.requestCalls).toBe(1);
    await waitFor(() => expect(screen.getByTestId('camera-view')).toBeTruthy());
  });

  it('when blocked, offers phone settings and still allows typing the barcode', async () => {
    const open = jest.spyOn(Linking, 'openSettings').mockResolvedValue();
    const { provider } = await renderApp(<ProductForm />, {
      provider: createFakeProvider([found]),
    });
    cameraControl.permission = { granted: false, canAskAgain: false, status: 'denied' };
    await openScanner();
    expect(screen.getByText(/Camera access is blocked/)).toBeTruthy();
    await fireEvent.press(screen.getByText('Open phone settings'));
    expect(open).toHaveBeenCalled();
    await openManualEntry();
    await fireEvent.changeText(screen.getByLabelText('Or type the barcode'), CODE);
    await fireEvent.press(screen.getByText('Look up'));
    await waitFor(() => expect(screen.getByTestId('scan-found')).toBeTruthy());
    expect(provider.calls).toEqual([CODE]);
  });
});

describe('scanner: product found', () => {
  it('looks the barcode up, prefills the form, keeps every field editable, and saves through the normal path', async () => {
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const { provider, productRepo, notifications } = await renderApp(<ProductForm />, {
      provider: createFakeProvider([found]),
    });
    await openScanner();
    expect(screen.getByTestId('camera-view')).toBeTruthy();
    expect(cameraControl.props?.barcodeScannerSettings).toEqual({
      barcodeTypes: ['ean13', 'ean8', 'upc_a', 'upc_e'],
    });
    await scan();
    await waitFor(() => expect(screen.getByTestId('scan-found')).toBeTruthy());
    expect(provider.calls).toEqual([CODE]);
    expect(screen.getByText('Nutella')).toBeTruthy();
    expect(screen.getByText('Package size: 400 g')).toBeTruthy();
    expect(screen.getByText(/expiry date is not stored in the barcode/i)).toBeTruthy();

    await fireEvent.press(screen.getByTestId('scan-use-barcode'));
    expect(screen.queryByTestId('camera-view')).toBeNull();
    expect(screen.getByLabelText('Product name, required').props.value).toBe('Nutella');
    expect(screen.getByLabelText('Brand').props.value).toBe('Ferrero');
    expect(screen.getByText('Barcode: ' + CODE)).toBeTruthy();
    expect(screen.getByText(/Filled in from the scan: name, brand, category/)).toBeTruthy();
    expect(screen.getByLabelText('Quantity').props.value).toBe(''); // package size is never copied into quantity
    expect(await productRepo.listAll()).toEqual([]); // nothing saved yet

    // The expiry date is still mandatory and is never invented.
    await fireEvent.press(screen.getByTestId('save-product'));
    expect(screen.getByText(/Choose an expiry date/)).toBeTruthy();
    expect(await productRepo.listAll()).toEqual([]);

    await fireEvent.changeText(screen.getByLabelText('Product name, required'), 'Nutella jar');
    await pickExpiry(new Date(2026, 11, 20, 12));
    await fireEvent.changeText(screen.getByLabelText('Quantity'), '2');
    await fireEvent.press(screen.getByTestId('save-product'));
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());

    const saved = await productRepo.listAll();
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({
      name: 'Nutella jar',
      brand: 'Ferrero',
      category: 'food',
      barcode: CODE,
      expiryDate: '2026-12-20',
      quantity: 2,
    });
    expect(notifications.store.size).toBe(3); // existing reminder behaviour is unchanged
  });

  it('never overwrites values the user already typed', async () => {
    await renderApp(<ProductForm />, { provider: createFakeProvider([found]) });
    await fireEvent.changeText(screen.getByLabelText('Product name, required'), 'My own name');
    await fireEvent.press(screen.getByLabelText('Medicines'));
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await openScanner();
    await scan();
    await waitFor(() => expect(screen.getByTestId('scan-use-barcode')).toBeTruthy());
    await fireEvent.press(screen.getByTestId('scan-use-barcode'));
    // A different typed name is never replaced silently: the user is asked, and "Keep mine" leaves it.
    expect(alert.mock.calls[0][0]).toBe('Replace what you entered?');
    expect(screen.getByLabelText('Product name, required').props.value).toBe('My own name');
    await act(async () => alert.mock.calls[0][2]!.find((b) => b.text === 'Keep mine')!.onPress!());
    expect(screen.getByLabelText('Product name, required').props.value).toBe('My own name');
    expect(screen.getByLabelText('Brand').props.value).toBe('Ferrero');
    expect(screen.getByLabelText('Medicines').props.accessibilityState.selected).toBe(true);
    expect(screen.getByText(/Filled in from the scan: brand/)).toBeTruthy();
  });

  it('ignores repeated detections while a lookup is running', async () => {
    let release!: (r: ProviderResult) => void;
    const provider = createFakeProvider();
    provider.lookup = (code) => {
      provider.calls.push(code);
      return new Promise<ProviderResult>((r) => (release = r));
    };
    await renderApp(<ProductForm />, { provider });
    await openScanner();
    await scan();
    await scan();
    await scan();
    expect(provider.calls).toEqual([CODE]);
    expect(screen.getByTestId('camera-view')).toBeTruthy(); // the camera stays on so the date photo can follow
    await act(async () => release(found));
    await waitFor(() => expect(screen.getByTestId('scan-found')).toBeTruthy());
  });

  it('ignores codes that are not retail product barcodes', async () => {
    const { provider } = await renderApp(<ProductForm />, {
      provider: createFakeProvider([found]),
    });
    await openScanner();
    await scan('https://example.com', 'qr');
    await scan('12345', 'ean13');
    await scan('3017620422004', 'ean13'); // bad check digit
    expect(provider.calls).toEqual([]);
    await scan(CODE);
    expect(provider.calls).toEqual([CODE]);
  });

  it('expands UPC-E scans to the canonical 13-digit key', async () => {
    const { provider } = await renderApp(<ProductForm />, {
      provider: createFakeProvider([found]),
    });
    await openScanner();
    await scan('01234565', 'upc_e');
    expect(provider.calls).toEqual(['0012345000065']);
  });
});

describe('scanner: not found, failures and offline', () => {
  it('keeps the barcode and lets the user enter details manually when the product is unknown', async () => {
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const { productRepo } = await renderApp(<ProductForm />, {
      provider: createFakeProvider([{ status: 'not_found' }]),
    });
    await openScanner();
    await scan();
    await waitFor(() => expect(screen.getByTestId('scan-not-found')).toBeTruthy());
    expect(screen.getByText('Product not found')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('scan-use-barcode'));
    expect(screen.getByText('Barcode: ' + CODE)).toBeTruthy();
    expect(screen.getByLabelText('Product name, required').props.value).toBe('');
    expect(screen.getByText(/Barcode saved\. Enter the product details/)).toBeTruthy();

    await fireEvent.changeText(screen.getByLabelText('Product name, required'), 'Local sweets');
    await fireEvent.press(screen.getByLabelText('Groceries & food'));
    await pickExpiry(new Date(2026, 11, 1, 12));
    await fireEvent.press(screen.getByTestId('save-product'));
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
    expect((await productRepo.listAll())[0]).toMatchObject({ name: 'Local sweets', barcode: CODE });
  });

  it('distinguishes a network failure, offers Retry and Manual entry, and never loses the barcode', async () => {
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const provider = createFakeProvider([{ status: 'error', reason: 'network' }, found]);
    const { productRepo } = await renderApp(<ProductForm />, { provider });
    await openScanner();
    await scan();
    await waitFor(() => expect(screen.getByTestId('scan-error')).toBeTruthy());
    expect(screen.getByText(/No internet connection/)).toBeTruthy();
    expect(screen.getByText(/Your barcode is kept/)).toBeTruthy();
    expect(screen.getByText(CODE)).toBeTruthy();

    await fireEvent.press(screen.getByTestId('scan-retry'));
    await waitFor(() => expect(screen.getByTestId('scan-found')).toBeTruthy());
    expect(provider.calls).toHaveLength(2);
    await fireEvent.press(screen.getByTestId('scan-use-barcode'));
    expect(screen.getByLabelText('Product name, required').props.value).toBe('Nutella');
    expect(await productRepo.listAll()).toEqual([]);
  });

  it('offline lookup does not block product creation through manual entry', async () => {
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const { productRepo } = await renderApp(<ProductForm />, {
      provider: createFakeProvider([{ status: 'error', reason: 'timeout' }]),
    });
    await openScanner();
    await scan();
    await waitFor(() => expect(screen.getByTestId('scan-error')).toBeTruthy());
    expect(screen.getByText('The lookup took too long.')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('scan-use-barcode'));
    await fireEvent.changeText(screen.getByLabelText('Product name, required'), 'Biscuits');
    await fireEvent.press(screen.getByLabelText('Groceries & food'));
    await pickExpiry(new Date(2026, 10, 25, 12));
    await fireEvent.press(screen.getByTestId('save-product'));
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
    expect((await productRepo.listAll())[0]).toMatchObject({ name: 'Biscuits', barcode: CODE });
  });

  it('validates a manually typed barcode before any network call', async () => {
    const { provider } = await renderApp(<ProductForm />);
    await openScanner();
    await openManualEntry();
    await fireEvent.changeText(screen.getByLabelText('Or type the barcode'), '3017620422004');
    await fireEvent.press(screen.getByText('Look up'));
    expect(screen.getByText(/doesn't look valid/)).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Or type the barcode'), '12ab');
    await fireEvent.press(screen.getByText('Look up'));
    expect(screen.getByText(/8, 12 or 13 digits/)).toBeTruthy();
    expect(provider.calls).toEqual([]);
  });
});

describe('scanner: cache and existing inventory', () => {
  it('serves a repeat scan from the local cache without another request', async () => {
    const { provider } = await renderApp(<ProductForm />, {
      provider: createFakeProvider([found]),
    });
    await openScanner();
    await scan();
    await waitFor(() => expect(screen.getByTestId('scan-found')).toBeTruthy());
    expect(screen.queryByText(/Saved on this phone/)).toBeNull();
    await fireEvent.press(screen.getByTestId('scan-remove'));
    await scan();
    await waitFor(() => expect(screen.getByText(/Saved on this phone/)).toBeTruthy());
    expect(provider.calls).toHaveLength(1);
    await fireEvent.press(screen.getByText('Refresh')); // explicit refresh asks the provider again
    await waitFor(() => expect(provider.calls).toHaveLength(2));
  });

  it('asks before adding a package of a barcode that is already in the inventory, and keeps separate expiry dates', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const existing = makeProduct({
      id: 'have1',
      name: 'Nutella',
      barcode: CODE,
      category: 'food',
      expiryDate: '2026-11-10',
    });
    const { productRepo } = await renderApp(<ProductForm />, {
      products: [existing],
      provider: createFakeProvider([found]),
    });
    await openScanner();
    await scan();
    await waitFor(() => expect(screen.getByTestId('scan-use-barcode')).toBeTruthy());
    await fireEvent.press(screen.getByTestId('scan-use-barcode'));
    expect(alert).toHaveBeenCalledTimes(1);
    const [title, message, buttons] = alert.mock.calls[0];
    expect(title).toBe('You already have this product');
    expect(message).toContain('10 Nov 2026');
    expect(buttons!.map((b) => b.text)).toEqual(['Cancel', 'Open existing', 'Add another batch']);
    // Nothing happened yet: the form is still empty and the existing item is untouched.
    expect(screen.getByLabelText('Product name, required').props.value).toBe('');
    expect(await productRepo.getById('have1')).toMatchObject({ expiryDate: '2026-11-10' });

    await act(async () => buttons![2].onPress!());
    expect(screen.getByLabelText('Product name, required').props.value).toBe('Nutella');
    await pickExpiry(new Date(2027, 1, 14, 12));
    await fireEvent.press(screen.getByTestId('save-product'));
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
    const all = await productRepo.listAll();
    expect(all.map((p) => p.expiryDate)).toEqual(['2026-11-10', '2027-02-14']);
    expect(new Set(all.map((p) => p.id)).size).toBe(2);
    expect(await productRepo.getById('have1')).toMatchObject({ expiryDate: '2026-11-10' }); // never overwritten
  });

  it('can open the existing item instead', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await renderApp(<ProductForm />, {
      products: [makeProduct({ id: 'have1', barcode: CODE, expiryDate: '2026-11-10' })],
      provider: createFakeProvider([found]),
    });
    await openScanner();
    await scan();
    await waitFor(() => expect(screen.getByTestId('scan-use-barcode')).toBeTruthy());
    await fireEvent.press(screen.getByTestId('scan-use-barcode'));
    await act(async () => alert.mock.calls[0][2]![1].onPress!());
    expect(mockRouter.push).toHaveBeenCalledWith({
      pathname: '/product/[id]',
      params: { id: 'have1' },
    });
  });

  it('does not treat consumed or discarded items as existing stock', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await renderApp(<ProductForm />, {
      products: [makeProduct({ barcode: CODE, status: 'consumed' })],
      provider: createFakeProvider([found]),
    });
    await openScanner();
    await scan();
    await waitFor(() => expect(screen.getByTestId('scan-use-barcode')).toBeTruthy());
    await fireEvent.press(screen.getByTestId('scan-use-barcode'));
    expect(alert).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Product name, required').props.value).toBe('Nutella');
  });

  it('lets the user remove a scanned barcode and closes the scanner without changes', async () => {
    await renderApp(<ProductForm />, { provider: createFakeProvider([found]) });
    await openScanner();
    await fireEvent.press(screen.getByTestId('scan-details-close'));
    expect(screen.queryByTestId('camera-view')).toBeNull();
    expect(screen.queryByTestId('barcode-row')).toBeNull();
    await openScanner();
    await scan();
    await waitFor(() => expect(screen.getByTestId('scan-use-barcode')).toBeTruthy());
    await fireEvent.press(screen.getByTestId('scan-use-barcode'));
    await fireEvent.press(screen.getByText('Remove barcode'));
    expect(screen.queryByTestId('barcode-row')).toBeNull();
  });
});

describe('one scanner: barcode and printed dates together', () => {
  const DATES: OcrLine[] = [
    { text: 'Some big logo', top: 10, height: 90 },
    { text: 'MFG: 22/08/2026', top: 300, height: 20 },
    { text: 'EXP: 22/11/2026', top: 340, height: 20 },
    { text: 'LOT: AB12345', top: 380, height: 20 },
  ];
  async function takePhoto() {
    await fireEvent.press(screen.getByTestId('scan-details-capture'));
    await waitFor(() => expect(screen.getByTestId('scan-details-review')).toBeTruthy());
  }

  it('reads the barcode from the live preview, the dates from one photo, and saves everything', async () => {
    const { productRepo, provider } = await renderApp(<ProductForm />, {
      provider: createFakeProvider([found]),
    });
    await openScanner();
    await scan();
    await waitFor(() => expect(screen.getByTestId('scan-found')).toBeTruthy());
    expect(screen.getByTestId('camera-view')).toBeTruthy(); // still pointing at the pack
    ocrControl.lines = DATES;
    await takePhoto();

    // One review: the product from the barcode (beating the logo text) and the dates from the photo.
    expect(screen.getByTestId('scan-found')).toBeTruthy();
    expect(screen.getByTestId('review-name').props.value).toBe('Nutella');
    expect(screen.getByTestId('review-brand').props.value).toBe('Ferrero');
    expect(screen.getByTestId('badge-name')).toHaveTextContent('High confidence');
    expect(screen.getByText(/22 Nov 2026/)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('scan-details-use'));

    expect(screen.getByLabelText('Product name, required').props.value).toBe('Nutella');
    expect(screen.getByText('Barcode: ' + CODE)).toBeTruthy();
    expect(screen.getByLabelText('Groceries & food').props.accessibilityState.selected).toBe(true);
    await fireEvent.press(screen.getByTestId('save-product'));
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
    expect(provider.calls).toEqual([CODE]);
    expect((await productRepo.listAll())[0]).toMatchObject({
      name: 'Nutella',
      brand: 'Ferrero',
      barcode: CODE,
      category: 'food',
      expiryDate: '2026-11-22',
      manufacturingDate: '2026-08-22',
      batchNumber: 'AB12345',
    });
  });

  it('finds the barcode in the date photo when the live preview did not see one', async () => {
    const { provider } = await renderApp(<ProductForm />, {
      provider: createFakeProvider([found]),
    });
    await openScanner();
    cameraControl.photoBarcodes = [{ data: CODE, type: 'ean13' }];
    ocrControl.lines = DATES;
    await takePhoto();
    expect(cameraControl.photoScans).toHaveLength(1);
    await waitFor(() => expect(screen.getByTestId('scan-found')).toBeTruthy());
    expect(provider.calls).toEqual([CODE]);
    expect(screen.getByTestId('review-name').props.value).toBe('Nutella');
  });

  it('does not search the photo for a barcode once one was read live', async () => {
    await renderApp(<ProductForm />, { provider: createFakeProvider([found]) });
    await openScanner();
    await scan();
    ocrControl.lines = DATES;
    await takePhoto();
    expect(cameraControl.photoScans).toEqual([]);
  });

  it('works without any barcode: the photo alone gives dates, and no product card appears', async () => {
    const { provider } = await renderApp(<ProductForm />);
    await openScanner();
    ocrControl.lines = DATES;
    await takePhoto();
    expect(screen.queryByTestId('scan-found')).toBeNull();
    expect(screen.queryByTestId('scan-looking')).toBeNull();
    await fireEvent.press(screen.getByTestId('scan-details-use'));
    expect(screen.queryByTestId('barcode-row')).toBeNull();
    expect(provider.calls).toEqual([]);
  });

  it('waits for a lookup that is still running before using the details, then fills the name', async () => {
    let release!: (r: ProviderResult) => void;
    const provider = createFakeProvider();
    provider.lookup = (code) => {
      provider.calls.push(code);
      return new Promise<ProviderResult>((r) => (release = r));
    };
    await renderApp(<ProductForm />, { provider });
    await openScanner();
    await scan();
    ocrControl.lines = DATES;
    await takePhoto();
    expect(screen.getByTestId('scan-looking')).toBeTruthy();
    expect(screen.getByTestId('scan-details-use').props.accessibilityState?.disabled).toBe(true);
    await act(async () => release(found));
    await waitFor(() => expect(screen.getByTestId('review-name').props.value).toBe('Nutella'));
    expect(screen.getByTestId('scan-details-use').props.accessibilityState?.disabled).toBe(false);
  });

  it('keeps what the user typed in the review even when the lookup arrives later', async () => {
    let release!: (r: ProviderResult) => void;
    const provider = createFakeProvider();
    provider.lookup = (code) => {
      provider.calls.push(code);
      return new Promise<ProviderResult>((r) => (release = r));
    };
    await renderApp(<ProductForm />, { provider });
    await openScanner();
    await scan();
    ocrControl.lines = DATES;
    await takePhoto();
    await fireEvent.changeText(screen.getByTestId('review-name'), 'My jar');
    await act(async () => release(found));
    await waitFor(() => expect(screen.getByTestId('review-brand').props.value).toBe('Ferrero'));
    expect(screen.getByTestId('review-name').props.value).toBe('My jar');
  });

  it('keeps the barcode and the dates when the product is unknown', async () => {
    await renderApp(<ProductForm />, { provider: createFakeProvider([{ status: 'not_found' }]) });
    await openScanner();
    await scan();
    await waitFor(() => expect(screen.getByTestId('scan-not-found')).toBeTruthy());
    ocrControl.lines = DATES.slice(1);
    await takePhoto();
    expect(screen.getByTestId('scan-not-found')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('scan-details-use'));
    expect(screen.getByText('Barcode: ' + CODE)).toBeTruthy();
    expect(screen.getByText('22 Nov 2026')).toBeTruthy();
    expect(screen.getByLabelText('Product name, required').props.value).toBe('');
  });

  it('lets the user drop the barcode in the review, leaving a dates-only result', async () => {
    await renderApp(<ProductForm />, { provider: createFakeProvider([found]) });
    await openScanner();
    await scan();
    await waitFor(() => expect(screen.getByTestId('scan-found')).toBeTruthy());
    ocrControl.lines = DATES;
    await takePhoto();
    await fireEvent.press(screen.getByTestId('scan-remove'));
    expect(screen.queryByTestId('scan-found')).toBeNull();
    await fireEvent.press(screen.getByTestId('scan-details-use'));
    expect(screen.queryByTestId('barcode-row')).toBeNull();
    expect(screen.getByText('22 Nov 2026')).toBeTruthy();
  });

  it('"Scan again" keeps the barcode, so only the date photo has to be retaken', async () => {
    const { provider } = await renderApp(<ProductForm />, {
      provider: createFakeProvider([found]),
    });
    await openScanner();
    await scan();
    await waitFor(() => expect(screen.getByTestId('scan-found')).toBeTruthy());
    ocrControl.lines = DATES;
    await takePhoto();
    await fireEvent.press(screen.getByTestId('scan-details-again'));
    expect(screen.getByTestId('scan-found')).toBeTruthy();
    expect(screen.getByTestId('camera-view')).toBeTruthy();
    expect(provider.calls).toEqual([CODE]);
  });

  it('asks about a barcode that is already in the inventory only when finishing, not on capture', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await renderApp(<ProductForm />, {
      products: [makeProduct({ id: 'have1', barcode: CODE, expiryDate: '2026-11-10' })],
      provider: createFakeProvider([found]),
    });
    await openScanner();
    await scan();
    await waitFor(() => expect(screen.getByTestId('scan-found')).toBeTruthy());
    ocrControl.lines = DATES;
    await takePhoto();
    expect(alert).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('scan-details-use'));
    expect(alert).toHaveBeenCalledTimes(1);
    expect(alert.mock.calls[0][0]).toBe('You already have this product');
    expect(screen.getByLabelText('Product name, required').props.value).toBe('');
    await act(async () => alert.mock.calls[0][2]![2].onPress!());
    expect(screen.getByLabelText('Product name, required').props.value).toBe('Nutella');
    expect(screen.getByText('22 Nov 2026')).toBeTruthy();
  });
});
