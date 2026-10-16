import React from 'react';
import { Alert, Linking } from 'react-native';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';

import { makeProduct } from '@/test-utils/fixtures';
import { cameraControl } from '@/test-utils/camera';
import { createFakeProvider } from '@/test-utils/fakeProvider';
import { mockRouter, pickerControl } from '@/test-utils/router';
import { renderApp } from '@/test-utils/renderApp';
import { ProductForm } from '@/features/products/ProductForm';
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
  await fireEvent.press(screen.getByTestId('scan-barcode'));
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
    expect(screen.getByText(/uses the camera only to read barcodes/)).toBeTruthy();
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

    await fireEvent.press(screen.getByTestId('scan-use'));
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
    await openScanner();
    await scan();
    await waitFor(() => expect(screen.getByTestId('scan-use')).toBeTruthy());
    await fireEvent.press(screen.getByTestId('scan-use'));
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
    expect(screen.queryByTestId('camera-view')).toBeNull(); // the camera is shut off while looking up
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
    await fireEvent.press(screen.getByTestId('scan-manual'));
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
    await fireEvent.press(screen.getByTestId('scan-use'));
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
    await fireEvent.press(screen.getByTestId('scan-manual'));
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
    await fireEvent.press(screen.getByText('Scan again'));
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
    await waitFor(() => expect(screen.getByTestId('scan-use')).toBeTruthy());
    await fireEvent.press(screen.getByTestId('scan-use'));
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
    await waitFor(() => expect(screen.getByTestId('scan-use')).toBeTruthy());
    await fireEvent.press(screen.getByTestId('scan-use'));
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
    await waitFor(() => expect(screen.getByTestId('scan-use')).toBeTruthy());
    await fireEvent.press(screen.getByTestId('scan-use'));
    expect(alert).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Product name, required').props.value).toBe('Nutella');
  });

  it('lets the user remove a scanned barcode and closes the scanner without changes', async () => {
    await renderApp(<ProductForm />, { provider: createFakeProvider([found]) });
    await openScanner();
    await fireEvent.press(screen.getByTestId('scanner-close'));
    expect(screen.queryByTestId('camera-view')).toBeNull();
    expect(screen.queryByTestId('barcode-row')).toBeNull();
    await openScanner();
    await scan();
    await waitFor(() => expect(screen.getByTestId('scan-use')).toBeTruthy());
    await fireEvent.press(screen.getByTestId('scan-use'));
    await fireEvent.press(screen.getByText('Remove barcode'));
    expect(screen.queryByTestId('barcode-row')).toBeNull();
  });
});
