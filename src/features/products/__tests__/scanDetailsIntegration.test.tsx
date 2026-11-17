import React from 'react';
import { Alert } from 'react-native';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react-native';

import { cameraControl } from '@/test-utils/camera';
import { createFakeProvider } from '@/test-utils/fakeProvider';
import type { OcrLine } from '@/domain/expiryScan/types';
import { ocrControl } from '@/test-utils/ocr';
import { makeProduct } from '@/test-utils/fixtures';
import { mockRouter, pickerControl } from '@/test-utils/router';
import { renderApp } from '@/test-utils/renderApp';
import { ProductDetail } from '../ProductDetail';
import { ProductForm } from '../ProductForm';

afterEach(() => jest.restoreAllMocks());

const SAMPLE: OcrLine[] = [
  { text: 'Toned Milk', top: 100, height: 60 },
  { text: 'MFG: 22/08/2026', top: 400, height: 22 },
  { text: 'EXP: 22/11/2026', top: 440, height: 22 },
  { text: 'LOT: AB12345', top: 480, height: 22 },
];

async function scanIntoForm(lines: OcrLine[] = SAMPLE) {
  ocrControl.lines = lines;
  await fireEvent.press(screen.getByTestId('scan-product'));
  await fireEvent.press(screen.getByTestId('scan-details-capture'));
  await waitFor(() => expect(screen.getByTestId('scan-details-review')).toBeTruthy());
  await fireEvent.press(screen.getByTestId('scan-details-use'));
}

describe('Add product: Scan expiry details', () => {
  it('offers one scanner for barcode and dates, only when adding', async () => {
    await renderApp(<ProductForm />);
    expect(screen.getByText('Scan product')).toBeTruthy();
    expect(screen.queryByText('Scan barcode')).toBeNull();
    expect(screen.queryByText('Scan expiry details')).toBeNull();
    // The button's icons say it reads both a barcode and a date.
    const button = within(screen.getByTestId('scan-product'));
    expect(button.getByText('icon:barcode-outline')).toBeTruthy();
    expect(button.getByText('icon:calendar-outline')).toBeTruthy();
    screen.unmount();
    await renderApp(<ProductForm />, {
      products: [makeProduct({ id: 'e' })],
      params: { id: 'e' },
    });
    expect(screen.queryByTestId('scan-product')).toBeNull();
  });

  it('fills the form from the verified scan and saves through the normal workflow', async () => {
    const { productRepo } = await renderApp(<ProductForm />);
    await scanIntoForm();

    expect(screen.getByDisplayValue('Toned Milk')).toBeTruthy();
    expect(screen.getByText('22 Nov 2026')).toBeTruthy();
    expect(screen.getByDisplayValue('AB12345')).toBeTruthy();
    expect(screen.getByText('22 Aug 2026')).toBeTruthy();
    expect(screen.getByTestId('scan-message')).toHaveTextContent(/Filled in from the scan/);

    // Category is still the user's choice, and validation still applies.
    await fireEvent.press(screen.getByTestId('save-product'));
    expect(screen.getByText('Choose a category.')).toBeTruthy();
    expect(await productRepo.listAll()).toEqual([]);

    await fireEvent.press(screen.getByLabelText('Groceries & food'));
    await fireEvent.press(screen.getByTestId('save-product'));
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
    expect((await productRepo.listAll())[0]).toMatchObject({
      name: 'Toned Milk',
      category: 'food',
      expiryDate: '2026-11-22',
      manufacturingDate: '2026-08-22',
      batchNumber: 'AB12345',
    });
  });

  it('never calculates an expiry date from a manufacturing date', async () => {
    await renderApp(<ProductForm />);
    await scanIntoForm([{ text: 'MFG 22/08/2026' }]);
    expect(screen.getByText('22 Aug 2026')).toBeTruthy();
    expect(screen.getByText('Choose a date')).toBeTruthy(); // the expiry field stays empty
  });

  it('keeps what the user already typed when the scan finds the same or nothing', async () => {
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await renderApp(<ProductForm />);
    await fireEvent.changeText(screen.getByLabelText('Product name, required'), 'Toned Milk');
    await scanIntoForm();
    expect(Alert.alert).not.toHaveBeenCalled(); // same value is not a conflict
    expect(screen.getByDisplayValue('Toned Milk')).toBeTruthy();
    expect(screen.getByDisplayValue('AB12345')).toBeTruthy();
  });

  it('asks before replacing a different typed value, and "Keep mine" leaves it alone', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await renderApp(<ProductForm />);
    await fireEvent.changeText(screen.getByLabelText('Product name, required'), 'My milk');
    await scanIntoForm();

    expect(alert).toHaveBeenCalledTimes(1);
    expect(alert.mock.calls[0][0]).toBe('Replace what you entered?');
    expect(alert.mock.calls[0][1]).toContain('name');
    // Nothing has changed yet.
    expect(screen.getByDisplayValue('My milk')).toBeTruthy();
    expect(screen.queryByDisplayValue('AB12345')).toBeNull();

    const buttons = alert.mock.calls[0][2]!;
    await act(async () => buttons.find((b) => b.text === 'Keep mine')!.onPress!());
    await waitFor(() => expect(screen.getByDisplayValue('AB12345')).toBeTruthy());
    expect(screen.getByDisplayValue('My milk')).toBeTruthy(); // typed name kept, empty fields filled
    expect(screen.getByText('22 Nov 2026')).toBeTruthy();
  });

  it('replaces the typed value only when the user chooses "Use scanned"', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await renderApp(<ProductForm />);
    await fireEvent.changeText(screen.getByLabelText('Product name, required'), 'My milk');
    await scanIntoForm();
    await act(async () =>
      alert.mock.calls[0][2]!.find((b) => b.text === 'Use scanned')!.onPress!(),
    );
    await waitFor(() => expect(screen.getByDisplayValue('Toned Milk')).toBeTruthy());
    expect(screen.queryByDisplayValue('My milk')).toBeNull();
  });

  it('does not replace an expiry date the user chose, without asking', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await renderApp(<ProductForm />);
    pickerControl.next = new Date(2026, 11, 31, 12);
    await fireEvent.press(screen.getByTestId('expiry-date-field'));
    await fireEvent.press(screen.getAllByTestId('date-picker-stub')[0]);
    await scanIntoForm();
    expect(alert.mock.calls[0][1]).toContain('expiry date');
    expect(screen.getByText('31 Dec 2026')).toBeTruthy();
  });

  it('works together with the barcode scanner: barcode, product details and batch all end up saved', async () => {
    const nutella = {
      barcode: '3017620422003',
      provider: 'openfoodfacts' as const,
      name: 'Nutella',
      brand: 'Ferrero',
      imageUrl: null,
      packageSize: '400 g',
      category: 'food' as const,
      categoryTags: [],
    };
    const { productRepo, provider } = await renderApp(<ProductForm />, {
      provider: createFakeProvider([{ status: 'found', product: nutella }]),
    });
    await fireEvent.press(screen.getByTestId('scan-product'));
    await act(async () => cameraControl.scan('3017620422003', 'ean13'));
    await waitFor(() => expect(screen.getByTestId('scan-found')).toBeTruthy());
    await fireEvent.press(screen.getByTestId('scan-use-barcode'));
    expect(provider.calls).toEqual(['3017620422003']);

    await scanIntoForm(SAMPLE.slice(1)); // dates and batch only; the name came from the barcode
    expect(screen.getByDisplayValue('Nutella')).toBeTruthy();
    expect(screen.getByText('Barcode: 3017620422003')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('save-product'));
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
    expect((await productRepo.listAll())[0]).toMatchObject({
      name: 'Nutella',
      brand: 'Ferrero',
      barcode: '3017620422003',
      expiryDate: '2026-11-22',
      manufacturingDate: '2026-08-22',
      batchNumber: 'AB12345',
    });
  });

  it('rejects a manufacturing date after the expiry date typed by hand', async () => {
    const { productRepo } = await renderApp(<ProductForm />);
    await scanIntoForm([{ text: 'EXP 22/11/2026' }, { text: 'Toned Milk', top: 1, height: 50 }]);
    await fireEvent.press(screen.getByLabelText('Groceries & food'));
    pickerControl.next = new Date(2026, 11, 25, 12);
    await fireEvent.press(screen.getByTestId('more-details'));
    await fireEvent.press(screen.getByTestId('manufacturing-date-field'));
    await fireEvent.press(screen.getAllByTestId('date-picker-stub')[0]);
    await fireEvent.press(screen.getByTestId('save-product'));
    expect(screen.getByText(/manufacturing date cannot be after the expiry date/i)).toBeTruthy();
    expect(await productRepo.listAll()).toEqual([]);
  });

  it('"Save and add another" clears the batch-specific scan details but keeps the product', async () => {
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const { productRepo } = await renderApp(<ProductForm />);
    await scanIntoForm();
    await fireEvent.press(screen.getByLabelText('Groceries & food'));
    await fireEvent.press(screen.getByText('Save and add another batch'));
    await waitFor(async () => expect(await productRepo.listAll()).toHaveLength(1));
    expect(screen.getByDisplayValue('Toned Milk')).toBeTruthy();
    expect(screen.queryByDisplayValue('AB12345')).toBeNull();
    expect(screen.queryByText('22 Aug 2026')).toBeNull();
  });
});

describe('Existing products and the new fields', () => {
  it('shows and edits manufacturing date and batch on an existing product', async () => {
    const { productRepo } = await renderApp(<ProductForm />, {
      products: [
        makeProduct({
          id: 'e1',
          name: 'Yogurt',
          manufacturingDate: '2026-09-01',
          batchNumber: 'K2209',
        }),
      ],
      params: { id: 'e1' },
    });
    expect(screen.getByDisplayValue('K2209')).toBeTruthy(); // "More details" opens by itself
    await fireEvent.changeText(screen.getByDisplayValue('K2209'), 'K2210');
    await fireEvent.press(screen.getByTestId('save-product'));
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
    expect(await productRepo.getById('e1')).toMatchObject({
      manufacturingDate: '2026-09-01',
      batchNumber: 'K2210',
    });
  });

  it('shows both on the product page, and nothing extra when they are absent', async () => {
    await renderApp(<ProductDetail />, {
      products: [
        makeProduct({
          id: 'd',
          name: 'Yogurt',
          manufacturingDate: '2026-09-01',
          batchNumber: 'K2209',
        }),
      ],
      params: { id: 'd' },
    });
    await fireEvent.press(screen.getByTestId('more-details'));
    expect(screen.getByText('Manufactured')).toBeTruthy();
    expect(screen.getByText('1 Sep 2026')).toBeTruthy();
    expect(screen.getByText('K2209')).toBeTruthy();
    screen.unmount();

    await renderApp(<ProductDetail />, {
      products: [makeProduct({ id: 'd2', name: 'Plain' })],
      params: { id: 'd2' },
    });
    await fireEvent.press(screen.getByTestId('more-details'));
    expect(screen.queryByText('Manufactured')).toBeNull();
    expect(screen.queryByText('Batch number')).toBeNull();
  });
});
