import React from 'react';
import { Alert } from 'react-native';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';

import { makeProduct } from '@/test-utils/fixtures';
import { mockRouter } from '@/test-utils/router';
import { renderApp } from '@/test-utils/renderApp';
import { ProductForm } from '../ProductForm';

afterEach(() => jest.restoreAllMocks());

// "Today" in the test clock is 2026-10-16, so the "1 month" shortcut is 2026-11-16.
const existing = (o = {}) =>
  makeProduct({ id: 'have1', name: 'Milk', category: 'food', expiryDate: '2026-11-16', ...o });

async function fillMilk(opts: { name?: string; shortcut?: string } = {}) {
  await fireEvent.changeText(screen.getByLabelText('Product name, required'), opts.name ?? 'Milk');
  await fireEvent.press(screen.getByLabelText('Groceries & food'));
  await fireEvent.press(screen.getByTestId(`expiry-shortcut-${opts.shortcut ?? 'month'}`));
}
const press = (text: string) => fireEvent.press(screen.getByText(text));
const choose = (alert: jest.SpyInstance, text: string) =>
  act(async () =>
    alert.mock.calls
      .at(-1)![2]
      .find((b: { text: string }) => b.text === text)
      .onPress(),
  );

describe('duplicate check on Save', () => {
  it('asks before saving the same product with the same expiry date, and saves nothing yet', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const { productRepo } = await renderApp(<ProductForm />, { products: [existing()] });
    await fillMilk();
    await fireEvent.press(screen.getByTestId('save-product'));

    expect(alert).toHaveBeenCalledTimes(1);
    const [title, message, buttons] = alert.mock.calls[0];
    expect(title).toBe('Looks like you already added this');
    expect(message).toContain('"Milk"');
    expect(message).toContain('16 Nov 2026');
    expect(buttons!.map((b) => b.text)).toEqual(['Cancel', 'Open existing', 'Add anyway']);
    expect(await productRepo.listAll()).toHaveLength(1);
    expect(mockRouter.back).not.toHaveBeenCalled();
  });

  it('"Add anyway" saves a separate product and never touches the existing one', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const old = existing();
    const { productRepo } = await renderApp(<ProductForm />, { products: [old] });
    await fillMilk();
    await fireEvent.press(screen.getByTestId('save-product'));
    await choose(alert, 'Add anyway');
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
    const all = await productRepo.listAll();
    expect(all).toHaveLength(2);
    expect(all.find((p) => p.id === 'have1')).toEqual(old);
  });

  it('"Cancel" keeps the form as it was and asks again on the next Save', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const { productRepo } = await renderApp(<ProductForm />, { products: [existing()] });
    await fillMilk();
    await fireEvent.press(screen.getByTestId('save-product'));
    await choose(alert, 'Cancel');
    expect(screen.getByDisplayValue('Milk')).toBeTruthy();
    expect(await productRepo.listAll()).toHaveLength(1);
    await fireEvent.press(screen.getByTestId('save-product'));
    expect(alert).toHaveBeenCalledTimes(2);
  });

  it('"Open existing" opens that product and saves nothing', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const { productRepo } = await renderApp(<ProductForm />, { products: [existing()] });
    await fillMilk();
    await fireEvent.press(screen.getByTestId('save-product'));
    await choose(alert, 'Open existing');
    expect(mockRouter.push).toHaveBeenCalledWith({
      pathname: '/product/[id]',
      params: { id: 'have1' },
    });
    expect(await productRepo.listAll()).toHaveLength(1);
  });

  it('ignores capitalization in the name', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await renderApp(<ProductForm />, { products: [existing()] });
    await fillMilk({ name: '  MILK ' });
    await fireEvent.press(screen.getByTestId('save-product'));
    expect(alert).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['a different expiry date (a new batch)', { shortcut: 'week' }, {}],
    ['a different brand', {}, { brand: 'Amul' }],
    ['a similar but different name', { name: 'Milk Chocolate' }, {}],
    ['a consumed twin', {}, { status: 'consumed' as const }],
    ['a different batch number on both', {}, { batchNumber: 'AB1' }],
  ])('does not ask for %s', async (_label, form, seed) => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const { productRepo } = await renderApp(<ProductForm />, { products: [existing(seed)] });
    await fillMilk(form);
    if ('batchNumber' in seed) {
      await fireEvent.press(screen.getByTestId('more-details'));
      await fireEvent.changeText(screen.getByTestId('batch-number-field'), 'AB2');
    }
    if ('brand' in seed) {
      await fireEvent.press(screen.getByTestId('more-details'));
      await fireEvent.changeText(screen.getByLabelText('Brand'), 'Mother Dairy');
    }
    await fireEvent.press(screen.getByTestId('save-product'));
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
    expect(alert).not.toHaveBeenCalled();
    expect(await productRepo.listAll()).toHaveLength(2);
  });

  it('applies to "Save and add another batch" too, and the form stays usable afterwards', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const { productRepo } = await renderApp(<ProductForm />, { products: [existing()] });
    await fillMilk();
    await press('Save and add another batch');
    expect(alert).toHaveBeenCalledTimes(1);
    await choose(alert, 'Add anyway');
    await waitFor(() => expect(screen.getByText(/Saved "Milk"/)).toBeTruthy());
    expect(await productRepo.listAll()).toHaveLength(2);
    expect(mockRouter.back).not.toHaveBeenCalled();
  });

  it('shows one prompt, and saves once, however fast Save is tapped', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const { productRepo } = await renderApp(<ProductForm />, { products: [existing()] });
    await fillMilk();
    await fireEvent.press(screen.getByTestId('save-product'));
    await fireEvent.press(screen.getByTestId('save-product'));
    expect(alert).toHaveBeenCalledTimes(1);
    await choose(alert, 'Add anyway');
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
    expect(await productRepo.listAll()).toHaveLength(2);
  });

  it('"Add another batch" from a product with a new expiry date saves without a prompt', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const { productRepo } = await renderApp(<ProductForm />, {
      products: [existing()],
      params: { copyFrom: 'have1' },
    });
    expect(screen.getByDisplayValue('Milk')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('expiry-shortcut-threeMonths'));
    await fireEvent.press(screen.getByTestId('save-product'));
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
    expect(alert).not.toHaveBeenCalled();
    expect((await productRepo.listAll()).map((p) => p.expiryDate)).toEqual([
      '2026-11-16',
      '2027-01-16',
    ]);
  });

  it('never asks when editing a product', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const twin = existing({ id: 'twin' });
    await renderApp(<ProductForm />, { products: [existing(), twin], params: { id: 'twin' } });
    await fireEvent.press(screen.getByTestId('save-product'));
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
    expect(alert).not.toHaveBeenCalled();
  });
});
