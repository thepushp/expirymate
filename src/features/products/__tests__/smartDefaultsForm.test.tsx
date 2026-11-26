import React from 'react';
import { AccessibilityInfo, Alert, Pressable, Text } from 'react-native';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';

import type { Product } from '@/domain/types';
import { useApp } from '@/features/app/AppProvider';
import { cameraControl } from '@/test-utils/camera';
import { createFakeProvider } from '@/test-utils/fakeProvider';
import { makeProduct } from '@/test-utils/fixtures';
import { ocrControl } from '@/test-utils/ocr';
import { mockRouter } from '@/test-utils/router';
import { renderApp } from '@/test-utils/renderApp';
import { ProductForm } from '../ProductForm';

afterEach(() => jest.restoreAllMocks());

const NAME = 'Product name, required';

let n = 0;
/** A past batch; every call is one day later so "most recent" is well defined. */
function past(o: Partial<Product> = {}): Product {
  n += 1;
  const iso = `2026-09-${String(n).padStart(2, '0')}T08:00:00.000Z`;
  return makeProduct({
    name: 'Milk',
    brand: 'Amul',
    category: 'food',
    quantity: 2,
    unit: 'l',
    lowStockThreshold: 1,
    storageLocation: 'Refrigerator',
    reminderOffsets: [5],
    expiryDate: '2026-10-20',
    purchaseDate: '2026-10-01',
    manufacturingDate: '2026-09-20',
    batchNumber: 'OLD-1',
    notes: 'old note',
    createdAt: iso,
    updatedAt: iso,
    ...o,
  });
}
beforeEach(() => {
  n = 0;
});

const type = (text: string) => fireEvent.changeText(screen.getByLabelText(NAME), text);
const rows = () => screen.queryAllByTestId(/^suggestion-(?!new)/);

describe('Smart defaults in the Add form', () => {
  it('first-time product: no suggestions appear', async () => {
    await renderApp(<ProductForm />);
    await type('Zzz');
    expect(rows()).toHaveLength(0);
    expect(screen.queryByTestId('suggestion-new')).toBeNull();
  });

  it('shows matching known products case-insensitively and keeps brands apart', async () => {
    await renderApp(<ProductForm />, {
      products: [past(), past({ brand: 'Mother Dairy' }), past({ name: 'Bread', brand: null })],
    });
    await type('MILK');
    expect(screen.getByTestId('suggestion-amul milk')).toBeTruthy();
    expect(screen.getByTestId('suggestion-mother dairy milk')).toBeTruthy();
    expect(rows()).toHaveLength(2);
    expect(screen.getByText(/Amul Milk · Groceries & food · Refrigerator/)).toBeTruthy();
  });

  it('suggests nothing for a single character', async () => {
    await renderApp(<ProductForm />, { products: [past()] });
    await type('m');
    expect(rows()).toHaveLength(0);
  });

  it('selecting a suggestion fills the defaults but never the dates, and saves a new batch', async () => {
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const old = past();
    const { productRepo } = await renderApp(<ProductForm />, { products: [old] });
    await type('milk');
    await fireEvent.press(screen.getByTestId('suggestion-amul milk'));

    expect(screen.getByDisplayValue('Milk')).toBeTruthy();
    expect(screen.getByDisplayValue('Amul')).toBeTruthy();
    expect(screen.getByLabelText('Quantity').props.value).toBe('2');
    expect(screen.getByDisplayValue('Refrigerator')).toBeTruthy();
    expect(screen.getByLabelText('Groceries & food').props.accessibilityState.selected).toBe(true);
    const caption = screen.getByTestId('suggest-message');
    expect(caption).toHaveTextContent(/Filled in from your earlier "Amul Milk"/);
    expect(caption).toHaveTextContent(
      /category, brand, quantity and unit, low-stock alert, storage location, reminders/,
    );
    expect(caption).not.toHaveTextContent('fields.');
    expect(rows()).toHaveLength(0); // the list closes after a pick

    // Dates and batch details are for the new batch.
    expect(screen.getByTestId('batch-number-field').props.value).toBe('');
    await fireEvent.press(screen.getByTestId('save-product'));
    expect(screen.getByText(/Choose an expiry date/)).toBeTruthy();

    await fireEvent.press(screen.getByTestId('expiry-shortcut-month'));
    await fireEvent.press(screen.getByTestId('save-product'));
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());

    const all = await productRepo.listAll();
    expect(all).toHaveLength(2); // history preserved, one new batch
    expect(all.find((p) => p.id === old.id)).toEqual(old);
    expect(all.find((p) => p.id !== old.id)).toMatchObject({
      name: 'Milk',
      brand: 'Amul',
      category: 'food',
      quantity: 2,
      unit: 'l',
      lowStockThreshold: 1,
      storageLocation: 'Refrigerator',
      remindersEnabled: true,
      reminderOffsets: [5],
      expiryDate: '2026-11-16',
      purchaseDate: '2026-10-16',
      manufacturingDate: null,
      batchNumber: null,
      notes: null,
      status: 'active',
    });
  });

  it('asks before replacing a typed value; "Keep mine" keeps it and fills the rest', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await renderApp(<ProductForm />, { products: [past()] });
    await fireEvent.press(screen.getByTestId('more-details'));
    await fireEvent.changeText(screen.getByLabelText('Brand'), 'Nestle');
    await type('milk');
    await fireEvent.press(screen.getByTestId('suggestion-amul milk'));

    expect(alert).toHaveBeenCalledTimes(1);
    expect(alert.mock.calls[0][0]).toBe('Replace what you entered?');
    expect(alert.mock.calls[0][1]).toContain('brand');
    expect(screen.getByDisplayValue('Nestle')).toBeTruthy();

    await act(async () => alert.mock.calls[0][2]!.find((b) => b.text === 'Keep mine')!.onPress!());
    expect(screen.getByDisplayValue('Nestle')).toBeTruthy();
    expect(screen.getByLabelText('Quantity').props.value).toBe('2'); // empty fields were still filled
  });

  it('"Use earlier" replaces the typed value after confirmation', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await renderApp(<ProductForm />, { products: [past()] });
    await fireEvent.press(screen.getByTestId('more-details'));
    await fireEvent.changeText(screen.getByLabelText('Brand'), 'Nestle');
    await type('milk');
    await fireEvent.press(screen.getByTestId('suggestion-amul milk'));
    await act(async () =>
      alert.mock.calls[0][2]!.find((b) => b.text === 'Use earlier')!.onPress!(),
    );
    expect(screen.getByDisplayValue('Amul')).toBeTruthy();
    expect(screen.queryByDisplayValue('Nestle')).toBeNull();
  });

  it('switching suggestions does not prompt about values the previous suggestion filled', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await renderApp(<ProductForm />, {
      products: [
        past(),
        past({ brand: 'Mother Dairy', quantity: 500, unit: 'ml', storageLocation: 'Pantry' }),
      ],
    });
    await type('amul');
    await fireEvent.press(screen.getByTestId('suggestion-amul milk'));
    await type('mother');
    await fireEvent.press(screen.getByTestId('suggestion-mother dairy milk'));

    expect(alert).not.toHaveBeenCalled();
    expect(screen.getByDisplayValue('Mother Dairy')).toBeTruthy();
    expect(screen.getByLabelText('Quantity').props.value).toBe('500');
    expect(screen.getByDisplayValue('Pantry')).toBeTruthy();
  });

  it('a value the user edits after a suggestion counts as typed again', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await renderApp(<ProductForm />, {
      products: [past(), past({ brand: 'Mother Dairy', storageLocation: 'Pantry' })],
    });
    await type('amul');
    await fireEvent.press(screen.getByTestId('suggestion-amul milk'));
    await fireEvent.changeText(screen.getByLabelText('Storage location'), 'Freezer');
    await type('mother');
    await fireEvent.press(screen.getByTestId('suggestion-mother dairy milk'));
    expect(alert).toHaveBeenCalledTimes(1);
    expect(alert.mock.calls[0][1]).toContain('storage location');
    expect(alert.mock.calls[0][1]).not.toContain('fields.');
  });

  it('after "Save and add another" the low-stock field stays visible, so a validation error is never hidden', async () => {
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await renderApp(<ProductForm />, { products: [past()] });
    await type('milk');
    await fireEvent.press(screen.getByTestId('suggestion-amul milk'));
    await fireEvent.press(screen.getByTestId('expiry-shortcut-month'));
    await fireEvent.press(screen.getByText('Save and add another batch'));
    await waitFor(() => expect(screen.getByText(/Saved "Milk"/)).toBeTruthy());

    // Quantity was cleared for the next batch; the low-stock value it depends on must still be on screen.
    expect(screen.getByLabelText('Quantity').props.value).toBe('');
    expect(screen.getByLabelText('Low-stock alert at or below').props.value).toBe('1');
    await fireEvent.press(screen.getByTestId('expiry-shortcut-month'));
    await fireEvent.press(screen.getByTestId('save-product'));
    expect(screen.getByText('Enter a quantity first to use low-stock alerts.')).toBeTruthy();
  });

  it('"Use … as a new product" closes the list and fills nothing', async () => {
    await renderApp(<ProductForm />, { products: [past()] });
    await type('milk');
    await fireEvent.press(screen.getByTestId('suggestion-new'));
    expect(rows()).toHaveLength(0);
    expect(screen.getByDisplayValue('milk')).toBeTruthy();
    expect(screen.queryByLabelText('Brand')).toBeNull(); // "More details" stayed closed
    await type('milky');
    expect(rows()).toHaveLength(0); // and it stays out of the way
  });

  it('learns the most common quantity, unit and storage over repeated purchases', async () => {
    await renderApp(<ProductForm />, {
      products: [past(), past({ quantity: 500, unit: 'ml', storageLocation: 'Pantry' }), past()],
    });
    await type('milk');
    await fireEvent.press(screen.getByTestId('suggestion-amul milk'));
    expect(screen.getByLabelText('Quantity').props.value).toBe('2');
    expect(screen.getByDisplayValue('Refrigerator')).toBeTruthy();
  });

  it('still suggests a product whose batches were all consumed', async () => {
    await renderApp(<ProductForm />, { products: [past({ status: 'consumed' })] });
    await type('milk');
    expect(rows()).toHaveLength(1);
  });

  it('shows no suggestions when editing', async () => {
    const mine = past({ name: 'Milkshake', brand: null });
    await renderApp(<ProductForm />, { products: [past(), mine], params: { id: mine.id } });
    await type('milk');
    expect(rows()).toHaveLength(0);
    expect(screen.queryByTestId('suggestion-new')).toBeNull();
  });
});

describe('Smart defaults with scanning', () => {
  const CODE = '3017620422003';
  const nutella = () =>
    past({
      name: 'Nutella',
      brand: 'Ferrero',
      barcode: CODE,
      quantity: 400,
      unit: 'g',
      storageLocation: 'Pantry',
      status: 'consumed', // finished, so the scanner's "you already have this" prompt stays out of the way
    });

  async function scanBarcode() {
    await fireEvent.press(screen.getByTestId('scan-product'));
    await act(async () => cameraControl.scan(CODE, 'ean13'));
    await waitFor(() => expect(screen.getByTestId('scan-use-barcode')).toBeTruthy());
    await fireEvent.press(screen.getByTestId('scan-use-barcode'));
  }

  it('a scanned barcode of a known product fills the empty defaults, even when the lookup finds nothing', async () => {
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await renderApp(<ProductForm />, { products: [nutella()] });
    await scanBarcode();

    expect(screen.getByDisplayValue('Nutella')).toBeTruthy();
    expect(screen.getByDisplayValue('Ferrero')).toBeTruthy();
    expect(screen.getByLabelText('Quantity').props.value).toBe('400');
    expect(screen.getByDisplayValue('Pantry')).toBeTruthy();
    expect(screen.getByLabelText('Groceries & food').props.accessibilityState.selected).toBe(true);
    expect(screen.getByTestId('suggest-message')).toHaveTextContent(
      /Recognised from your earlier "Ferrero Nutella"/,
    );
    expect(screen.getByTestId('expiry-date-field')).toHaveTextContent(/Choose a date/);
  });

  it('also works through "Add another batch" when the same barcode is still in the inventory', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await renderApp(<ProductForm />, { products: [{ ...nutella(), status: 'active' }] });
    await fireEvent.press(screen.getByTestId('scan-product'));
    await act(async () => cameraControl.scan(CODE, 'ean13'));
    await waitFor(() => expect(screen.getByTestId('scan-use-barcode')).toBeTruthy());
    await fireEvent.press(screen.getByTestId('scan-use-barcode'));
    expect(alert.mock.calls[0][0]).toBe('You already have this product');
    await act(async () =>
      alert.mock.calls[0][2]!.find((b) => b.text === 'Add another batch')!.onPress!(),
    );
    expect(screen.getByLabelText('Quantity').props.value).toBe('400');
    expect(screen.getByDisplayValue('Pantry')).toBeTruthy();
  });

  it('a scan never overwrites what the user already typed', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await renderApp(<ProductForm />, { products: [nutella()] });
    await fireEvent.press(screen.getByTestId('more-details'));
    await fireEvent.changeText(screen.getByLabelText('Storage location'), 'Freezer');
    await fireEvent.changeText(screen.getByLabelText('Quantity'), '9');
    await scanBarcode();

    expect(alert).not.toHaveBeenCalled();
    expect(screen.getByDisplayValue('Freezer')).toBeTruthy();
    expect(screen.getByLabelText('Quantity').props.value).toBe('9');
    expect(screen.getByDisplayValue('Ferrero')).toBeTruthy(); // the empty brand was still filled
  });

  it('an unknown barcode leaves the defaults alone', async () => {
    await renderApp(<ProductForm />, { products: [past()] });
    await scanBarcode();
    expect(screen.queryByTestId('suggest-message')).toBeNull();
    expect(screen.getByText(`Barcode: ${CODE}`)).toBeTruthy();
  });

  it('a barcode known to the lookup but not to the history applies nothing extra', async () => {
    await renderApp(<ProductForm />, {
      products: [past()],
      provider: createFakeProvider([
        {
          status: 'found',
          product: {
            barcode: CODE,
            provider: 'openfoodfacts',
            name: 'Nutella',
            brand: 'Ferrero',
            imageUrl: null,
            packageSize: null,
            category: 'food',
            categoryTags: [],
          },
        },
      ]),
    });
    await scanBarcode();
    expect(screen.getByDisplayValue('Nutella')).toBeTruthy();
    expect(screen.queryByTestId('suggest-message')).toBeNull();
  });

  it('an OCR scan with a known name shows suggestions but applies nothing', async () => {
    await renderApp(<ProductForm />, {
      products: [past({ name: 'Toned Milk', brand: null, quantity: 3 })],
    });
    ocrControl.lines = [
      { text: 'Toned Milk', top: 100, height: 60 },
      { text: 'EXP: 22/11/2026', top: 440, height: 22 },
    ];
    await fireEvent.press(screen.getByTestId('scan-product'));
    await fireEvent.press(screen.getByTestId('scan-details-capture'));
    await waitFor(() => expect(screen.getByTestId('scan-details-review')).toBeTruthy());
    await fireEvent.press(screen.getByTestId('scan-details-use'));

    expect(screen.getByDisplayValue('Toned Milk')).toBeTruthy();
    expect(screen.getByTestId('suggestion-toned milk')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('more-details'));
    expect(screen.getByLabelText('Quantity').props.value).toBe('');
    expect(screen.getByText('22 Nov 2026')).toBeTruthy();
  });
});

describe('Smart defaults: follow-ups', () => {
  const CODE = '3017620422003';
  const nutella = (o: Partial<Product> = {}) =>
    past({
      name: 'Nutella',
      brand: 'Ferrero',
      barcode: CODE,
      quantity: 400,
      unit: 'g',
      storageLocation: 'Pantry',
      status: 'consumed',
      ...o,
    });
  const useScannedBarcode = async () => {
    await fireEvent.press(screen.getByTestId('scan-product'));
    await act(async () => cameraControl.scan(CODE, 'ean13'));
    await waitFor(() => expect(screen.getByTestId('scan-use-barcode')).toBeTruthy());
    await fireEvent.press(screen.getByTestId('scan-use-barcode'));
  };

  it('scanning after picking a suggestion replaces the picked values instead of treating them as typed', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await renderApp(<ProductForm />, {
      products: [past(), nutella()],
      provider: createFakeProvider([
        {
          status: 'found',
          product: {
            barcode: CODE,
            provider: 'openfoodfacts',
            name: 'Nutella',
            brand: 'Ferrero',
            imageUrl: null,
            packageSize: null,
            category: 'food',
            categoryTags: [],
          },
        },
      ]),
    });
    await type('milk');
    await fireEvent.press(screen.getByTestId('suggestion-amul milk')); // brand Amul, 2 l, Refrigerator
    await useScannedBarcode();

    // Only the name (which the user chose) is asked about; the picked brand is not.
    expect(alert).toHaveBeenCalledTimes(1);
    expect(alert.mock.calls[0][1]).toContain('name');
    expect(alert.mock.calls[0][1]).not.toContain('brand');
    await act(async () =>
      alert.mock.calls[0][2]!.find((b) => b.text === 'Use scanned')!.onPress!(),
    );

    expect(screen.getByDisplayValue('Ferrero')).toBeTruthy();
    expect(screen.getByLabelText('Quantity').props.value).toBe('400');
    expect(screen.getByDisplayValue('Pantry')).toBeTruthy();
    expect(screen.queryByDisplayValue('Refrigerator')).toBeNull();
  });

  it('a recognised barcode neither reopens the suggestions nor claims nothing was filled', async () => {
    await renderApp(<ProductForm />, { products: [nutella()] });
    await useScannedBarcode();
    expect(screen.getByDisplayValue('Nutella')).toBeTruthy();
    expect(screen.queryByTestId('suggestion-new')).toBeNull();
    expect(rows()).toHaveLength(0);
    expect(screen.queryByTestId('scan-message')).toBeNull();
    expect(screen.getByTestId('suggest-message')).toHaveTextContent(/Recognised from your earlier/);
  });

  it('a recognised barcode clears the errors of the fields it filled', async () => {
    await renderApp(<ProductForm />, { products: [nutella()] });
    await fireEvent.press(screen.getByTestId('save-product'));
    expect(screen.getByText('Enter a product name.')).toBeTruthy();
    expect(screen.getByText('Choose a category.')).toBeTruthy();
    await useScannedBarcode();
    expect(screen.queryByText('Enter a product name.')).toBeNull();
    expect(screen.queryByText('Choose a category.')).toBeNull();
  });

  it('"new product" only silences suggestions until the name is cleared', async () => {
    await renderApp(<ProductForm />, { products: [past()] });
    await type('milk');
    await fireEvent.press(screen.getByTestId('suggestion-new'));
    await type('milky');
    expect(rows()).toHaveLength(0);
    await type('');
    await type('milk');
    expect(rows()).toHaveLength(1);
  });

  it('announces the suggestions once, and gives each row a hint', async () => {
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    announce.mockClear(); // RN's jest setup already mocks it, so earlier tests' calls would otherwise count
    await renderApp(<ProductForm />, { products: [past()] });
    await type('mi');
    await type('mil');
    await type('milk');
    expect(announce).toHaveBeenCalledTimes(1);
    expect(announce.mock.calls[0][0]).toMatch(/1 earlier product/);
    expect(screen.getByTestId('suggestion-amul milk').props.accessibilityHint).toMatch(
      /Fills in the details/,
    );
  });

  it('works in Hindi without showing any raw translation keys', async () => {
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await renderApp(<ProductForm />, { products: [past()], deviceLanguages: ['hi-IN'] });
    await fireEvent.changeText(screen.getByPlaceholderText('जैसे फुल क्रीम दूध'), 'milk');
    await fireEvent.press(screen.getByTestId('suggestion-amul milk'));
    const caption = screen.getByTestId('suggest-message');
    expect(caption).toHaveTextContent(/आपके पहले वाले "Amul Milk"/);
    expect(caption).not.toHaveTextContent(/fields\.|form\.suggest/);
    expect(screen.getByText(/Amul Milk/)).toBeTruthy();
  });

  it('stops suggesting a product once it has been deleted', async () => {
    const old = past();
    function WithDelete() {
      const app = useApp();
      return (
        <>
          <ProductForm />
          <Pressable testID="delete-old" onPress={() => void app.deleteProduct(old.id)}>
            <Text>delete</Text>
          </Pressable>
        </>
      );
    }
    await renderApp(<WithDelete />, { products: [old] });
    await type('milk');
    expect(rows()).toHaveLength(1);
    await fireEvent.press(screen.getByTestId('delete-old'));
    await waitFor(() => expect(rows()).toHaveLength(0));
  });

  it('"add another batch" starts without a suggestion list but suggests once the name is edited', async () => {
    const old = past();
    await renderApp(<ProductForm />, { products: [old], params: { copyFrom: old.id } });
    expect(screen.getByDisplayValue('Milk')).toBeTruthy();
    expect(rows()).toHaveLength(0);
    expect(screen.queryByTestId('suggestion-new')).toBeNull();
    await type('milk');
    expect(rows()).toHaveLength(1);
  });
});
