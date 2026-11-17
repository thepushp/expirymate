import React from 'react';
import { Alert } from 'react-native';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';

import { Dashboard } from '@/features/dashboard/Dashboard';
import { ExpiredList } from '@/features/inventory/ExpiredList';
import { Inventory } from '@/features/inventory/Inventory';
import { createFakeProvider } from '@/test-utils/fakeProvider';
import { makeProduct } from '@/test-utils/fixtures';
import { renderApp } from '@/test-utils/renderApp';
import { cameraControl } from '@/test-utils/camera';
import { mockRouter, pickerControl } from '@/test-utils/router';
import type { ProductMetadata } from '@/services/lookup/types';
import { ProductDetail } from '../ProductDetail';
import { ProductForm } from '../ProductForm';

afterEach(() => jest.restoreAllMocks());

const CODE = '3017620422003';
const IMG = 'https://images.example/nutella.jpg';
const OTHER = 'https://images.example/other.jpg';
const meta = (imageUrl: string | null): ProductMetadata => ({
  barcode: CODE,
  provider: 'openfoodfacts',
  name: 'Nutella',
  brand: 'Ferrero',
  imageUrl,
  packageSize: null,
  category: 'food',
  categoryTags: [],
});
const providerWith = (imageUrl: string | null) =>
  createFakeProvider([{ status: 'found', product: meta(imageUrl) }]);

const HIDDEN = { includeHiddenElements: true };
const thumb = (id: string) => screen.queryByTestId(`thumb-${id}-image`, HIDDEN);

const withImage = makeProduct({
  id: 'milk',
  name: 'Milk',
  imageUrl: IMG,
  expiryDate: '2026-10-18',
  quantity: 2,
  unit: 'l',
});
const withoutImage = makeProduct({ id: 'rice', name: 'Rice', expiryDate: '2026-11-18' });
const expired = makeProduct({
  id: 'old',
  name: 'Old curd',
  imageUrl: OTHER,
  expiryDate: '2026-10-01',
});

async function scanAndUse(code = CODE) {
  await fireEvent.press(screen.getByTestId('scan-product'));
  await act(async () => {
    cameraControl.scan(code, 'ean13');
  });
  await waitFor(() => expect(screen.getByTestId('scan-use-barcode')).toBeTruthy());
  await fireEvent.press(screen.getByTestId('scan-use-barcode'));
}
async function pickExpiry(date: Date) {
  pickerControl.next = date;
  if (!screen.queryByTestId('date-picker-stub'))
    await fireEvent.press(screen.getByTestId('expiry-date-field'));
  await fireEvent.press(screen.getAllByTestId('date-picker-stub')[0]);
}

describe('thumbnails in lists', () => {
  it('inventory rows show the stored picture or a placeholder, and search/filter still work', async () => {
    await renderApp(<Inventory />, { products: [withImage, withoutImage] });
    expect(thumb('milk')?.props.source.uri).toBe(IMG);
    expect(thumb('rice')).toBeNull();
    expect(screen.getByTestId('thumb-rice-placeholder', HIDDEN)).toBeTruthy();
    expect(screen.getByText('Milk')).toBeTruthy();
    expect(screen.getByText(/2 l/)).toBeTruthy();

    await fireEvent.changeText(screen.getByTestId('search-input'), 'rice');
    expect(screen.queryByTestId('product-milk')).toBeNull();
    expect(screen.getByTestId('product-rice')).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('search-input'), '');
    expect(screen.getByTestId('product-milk')).toBeTruthy();
  });

  it('a failed picture falls back to the placeholder without hiding the product', async () => {
    await renderApp(<Inventory />, { products: [withImage] });
    await fireEvent(thumb('milk')!, 'error');
    expect(thumb('milk')).toBeNull();
    expect(screen.getByTestId('thumb-milk-placeholder', HIDDEN)).toBeTruthy();
    expect(screen.getByTestId('product-milk')).toBeTruthy();
  });

  it('shows pictures on the dashboard and the expired list', async () => {
    await renderApp(<Dashboard />, { products: [withImage, withoutImage] });
    expect(thumb('milk')?.props.source.uri).toBe(IMG);
    await screen.unmount();
    await renderApp(<ExpiredList />, { products: [expired] });
    expect(thumb('old')?.props.source.uri).toBe(OTHER);
  });

  it('each row keeps its own picture, never another product’s', async () => {
    await renderApp(<Inventory />, { products: [withImage, expired, withoutImage] });
    expect(thumb('milk')?.props.source.uri).toBe(IMG);
    expect(thumb('old')?.props.source.uri).toBe(OTHER);
    expect(thumb('rice')).toBeNull();
  });
});

describe('product details', () => {
  it('shows a larger picture, or a placeholder when there is none', async () => {
    await renderApp(<ProductDetail />, { products: [withImage], params: { id: 'milk' } });
    expect(screen.getByTestId('detail-image-image', HIDDEN).props.source.uri).toBe(IMG);
    await screen.unmount();
    await renderApp(<ProductDetail />, { products: [withoutImage], params: { id: 'rice' } });
    expect(screen.queryByTestId('detail-image-image', HIDDEN)).toBeNull();
    expect(screen.getByLabelText('No picture available')).toBeTruthy();
  });

  it('announces a failed load in English', async () => {
    await renderApp(<ProductDetail />, { products: [withImage], params: { id: 'milk' } });
    await fireEvent(screen.getByTestId('detail-image-image', HIDDEN), 'load');
    expect(screen.getByLabelText('Picture of Milk')).toBeTruthy();
    await fireEvent(screen.getByTestId('detail-image-image', HIDDEN), 'error');
    expect(screen.getByLabelText('The picture could not be loaded')).toBeTruthy();
  });

  it('uses Hindi labels when the language is Hindi', async () => {
    await renderApp(<ProductDetail />, {
      products: [withImage, withoutImage],
      params: { id: 'milk' },
      settings: { language: 'hi' },
    });
    await fireEvent(screen.getByTestId('detail-image-image', HIDDEN), 'load');
    expect(screen.getByLabelText('Milk की तस्वीर')).toBeTruthy();
    await fireEvent(screen.getByTestId('detail-image-image', HIDDEN), 'error');
    expect(screen.getByLabelText('तस्वीर लोड नहीं हो सकी')).toBeTruthy();
    await screen.unmount();
    await renderApp(<ProductDetail />, {
      products: [withoutImage],
      params: { id: 'rice' },
      settings: { language: 'hi' },
    });
    expect(screen.getByLabelText('कोई तस्वीर उपलब्ध नहीं है')).toBeTruthy();
  });
});

describe('barcode lookup to saved product', () => {
  it('carries the looked-up picture through the form and stores the URL, shown right after saving', async () => {
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const { productRepo, provider } = await renderApp(<ProductForm />, {
      provider: providerWith(IMG),
    });
    await scanAndUse();
    await pickExpiry(new Date(2026, 11, 20, 12));
    await fireEvent.press(screen.getByTestId('save-product'));
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
    expect(provider.calls).toEqual([CODE]); // the picture came from the one lookup
    const [saved] = await productRepo.listAll();
    expect(saved).toMatchObject({ barcode: CODE, imageUrl: IMG });

    await screen.unmount();
    await renderApp(<Inventory />, { products: [saved] });
    expect(thumb(saved.id)?.props.source.uri).toBe(IMG);
  });

  it('works without a picture: manual entry saves with no image and no error', async () => {
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const { productRepo } = await renderApp(<ProductForm />, { provider: providerWith(null) });
    await scanAndUse();
    await pickExpiry(new Date(2026, 11, 20, 12));
    await fireEvent.press(screen.getByTestId('save-product'));
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
    expect((await productRepo.listAll())[0]).toMatchObject({ barcode: CODE, imageUrl: null });
  });

  it('manual products without any scan keep working', async () => {
    const { productRepo } = await renderApp(<ProductForm />);
    await fireEvent.changeText(screen.getByLabelText('Product name, required'), 'Bread');
    await fireEvent.press(screen.getByLabelText('Groceries & food'));
    await pickExpiry(new Date(2026, 11, 20, 12));
    await fireEvent.press(screen.getByTestId('save-product'));
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
    expect((await productRepo.listAll())[0]).toMatchObject({ name: 'Bread', imageUrl: null });
  });

  it('serves the picture from the local barcode cache when offline', async () => {
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const { productRepo, db } = await renderApp(<ProductForm />, { provider: providerWith(IMG) });
    await scanAndUse(); // populates the cache
    await screen.unmount();
    const offline = createFakeProvider([{ status: 'error', reason: 'network' }]);
    await renderApp(<ProductForm />, { db, provider: offline });
    await scanAndUse();
    await pickExpiry(new Date(2026, 11, 21, 12));
    await fireEvent.press(screen.getByTestId('save-product'));
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
    expect(offline.calls).toEqual([]); // fresh cache hit, no request
    expect((await productRepo.listAll()).every((p) => p.imageUrl === IMG)).toBe(true);
  });
});

describe('editing keeps the picture', () => {
  it('preserves the image URL when other fields change', async () => {
    const { productRepo } = await renderApp(<ProductForm />, {
      products: [{ ...withImage, barcode: CODE }],
      params: { id: 'milk' },
    });
    await fireEvent.changeText(screen.getByLabelText('Product name, required'), 'Toned milk');
    await fireEvent.changeText(screen.getByLabelText('Quantity'), '5');
    await fireEvent.press(screen.getByTestId('save-product'));
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
    expect(await productRepo.getById('milk')).toMatchObject({
      name: 'Toned milk',
      quantity: 5,
      imageUrl: IMG,
    });
  });

  it('quantity and lifecycle actions do not touch the picture', async () => {
    const { productRepo } = await renderApp(<ProductDetail />, {
      products: [withImage],
      params: { id: 'milk' },
    });
    await fireEvent.press(screen.getByText('Mark as consumed'));
    await waitFor(async () => expect((await productRepo.getById('milk'))?.status).toBe('consumed'));
    expect((await productRepo.getById('milk'))?.imageUrl).toBe(IMG);
  });

  it('"add another batch" from a product copies its picture; the original is untouched', async () => {
    const { productRepo } = await renderApp(<ProductForm />, {
      products: [withImage],
      params: { copyFrom: 'milk' },
    });
    await fireEvent.changeText(screen.getByLabelText('Quantity'), '1');
    await pickExpiry(new Date(2026, 11, 30, 12));
    await fireEvent.press(screen.getByTestId('save-product'));
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
    const all = await productRepo.listAll();
    expect(all).toHaveLength(2);
    expect(all.every((p) => p.imageUrl === IMG)).toBe(true);
  });
});

describe('scanning a product that is already in the inventory', () => {
  it('never changes the existing picture; the new batch gets the scanned one', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const existing = makeProduct({
      id: 'have1',
      barcode: CODE,
      name: 'My Nutella',
      imageUrl: OTHER,
      expiryDate: '2026-11-10',
    });
    const { productRepo } = await renderApp(<ProductForm />, {
      products: [existing],
      provider: providerWith(IMG),
    });
    await scanAndUse();
    const buttons = alert.mock.calls[0][2]!;
    await act(async () => buttons[2].onPress!()); // Add another batch
    await pickExpiry(new Date(2027, 1, 14, 12));
    await fireEvent.press(screen.getByTestId('save-product'));
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
    expect(await productRepo.getById('have1')).toEqual(existing);
    const batch = (await productRepo.listAll()).find((p) => p.id !== 'have1');
    expect(batch?.imageUrl).toBe(IMG);
  });

  it('cancelling leaves the form and the existing product unchanged', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const existing = makeProduct({ id: 'have1', barcode: CODE, imageUrl: OTHER });
    const { productRepo } = await renderApp(<ProductForm />, {
      products: [existing],
      provider: providerWith(IMG),
    });
    await scanAndUse();
    expect(screen.getByLabelText('Product name, required').props.value).toBe('');
    expect(alert.mock.calls[0][2]!.map((b) => b.text)).toContain('Cancel');
    expect(await productRepo.getById('have1')).toEqual(existing);
  });
});
