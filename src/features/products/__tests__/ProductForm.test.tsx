import React from 'react';
import { Alert } from 'react-native';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';

import { makeProduct } from '@/test-utils/fixtures';
import { mockRouter, pickerControl } from '@/test-utils/router';
import { renderApp } from '@/test-utils/renderApp';
import { ProductForm } from '../ProductForm';

afterEach(() => jest.restoreAllMocks());

async function pickExpiry(date: Date) {
  pickerControl.next = date;
  if (!screen.queryByTestId('date-picker-stub'))
    await fireEvent.press(screen.getByTestId('expiry-date-field'));
  await fireEvent.press(screen.getAllByTestId('date-picker-stub')[0]);
}

describe('ProductForm — add', () => {
  it('shows understandable validation messages and saves nothing when invalid', async () => {
    const { productRepo } = await renderApp(<ProductForm />);
    await fireEvent.press(screen.getByTestId('save-product'));
    expect(screen.getByText('Enter a product name.')).toBeTruthy();
    expect(screen.getByText('Choose a category.')).toBeTruthy();
    expect(screen.getByText(/Choose an expiry date/)).toBeTruthy();
    expect(await productRepo.listAll()).toEqual([]);
  });

  it('starts with only the essentials and keeps everything else under "More details"', async () => {
    await renderApp(<ProductForm />);
    expect(screen.getByLabelText('Product name, required')).toBeTruthy();
    expect(screen.getByLabelText('Groceries & food')).toBeTruthy();
    expect(screen.getByTestId('expiry-date-field')).toBeTruthy();
    expect(screen.queryByLabelText('Brand')).toBeNull();
    expect(screen.queryByLabelText('Quantity')).toBeNull();
    expect(screen.queryByTestId('purchase-date-field')).toBeNull();
    await fireEvent.press(screen.getByTestId('more-details'));
    expect(screen.getByLabelText('Brand')).toBeTruthy();
    expect(screen.getByLabelText('Quantity')).toBeTruthy();
    expect(screen.getByTestId('purchase-date-field')).toBeTruthy();
    expect(screen.getByLabelText('Remind me about this product')).toBeTruthy();
  });

  it('saves with just a name, category and expiry date, using sensible defaults', async () => {
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const { productRepo } = await renderApp(<ProductForm />);
    await fireEvent.changeText(screen.getByLabelText('Product name, required'), 'Bread');
    await fireEvent.press(screen.getByLabelText('Groceries & food'));
    await pickExpiry(new Date(2026, 10, 30, 12));
    await fireEvent.press(screen.getByTestId('save-product'));
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
    expect((await productRepo.listAll())[0]).toMatchObject({
      name: 'Bread',
      expiryDate: '2026-11-30',
      quantity: null,
      purchaseDate: '2026-10-16',
      remindersEnabled: true,
      reminderOffsets: [7, 3, 0],
    });
  });

  it('sets the expiry date with one tap from the quick options', async () => {
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const { productRepo } = await renderApp(<ProductForm />);
    await fireEvent.changeText(screen.getByLabelText('Product name, required'), 'Cheese');
    await fireEvent.press(screen.getByLabelText('Groceries & food'));
    await fireEvent.press(screen.getByTestId('expiry-shortcut-month'));
    expect(screen.getByTestId('expiry-shortcut-month').props.accessibilityState.selected).toBe(
      true,
    );
    await fireEvent.press(screen.getByTestId('save-product'));
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
    expect((await productRepo.listAll())[0].expiryDate).toBe('2026-11-16');
  });

  it('opens "More details" by itself when a hidden field has a problem', async () => {
    await renderApp(<ProductForm />);
    await fireEvent.changeText(screen.getByLabelText('Product name, required'), 'Soap');
    await fireEvent.press(screen.getByLabelText('Other'));
    await pickExpiry(new Date(2026, 10, 30, 12));
    await fireEvent.press(screen.getByTestId('more-details'));
    await fireEvent.changeText(screen.getByLabelText('Quantity'), 'lots');
    await fireEvent.press(screen.getByTestId('more-details')); // collapse again
    expect(screen.queryByLabelText('Quantity')).toBeNull();
    await fireEvent.press(screen.getByTestId('save-product'));
    expect(screen.getByText('Enter a number, for example 2 or 0.5.')).toBeTruthy();
  });

  it('explains why the expiry date is required', async () => {
    await renderApp(<ProductForm />);
    expect(screen.getByText(/Required in this version/)).toBeTruthy();
  });

  it('adds a product with the default reminders and schedules notifications', async () => {
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const { productRepo, notifications } = await renderApp(<ProductForm />);
    await fireEvent.changeText(screen.getByLabelText('Product name, required'), '  Greek yogurt ');
    await fireEvent.press(screen.getByLabelText('Groceries & food'));
    await pickExpiry(new Date(2026, 10, 30, 12));
    await fireEvent.press(screen.getByTestId('more-details'));
    await fireEvent.changeText(screen.getByLabelText('Quantity'), '4');
    await fireEvent.press(screen.getByText('pieces'));
    await fireEvent.press(screen.getByTestId('save-product'));

    await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
    const saved = await productRepo.listAll();
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({
      name: 'Greek yogurt',
      category: 'food',
      expiryDate: '2026-11-30',
      quantity: 4,
      unit: 'pieces',
      reminderOffsets: [7, 3, 0],
      status: 'active',
    });
    expect([...notifications.store.keys()].sort()).toEqual(
      [`em|${saved[0].id}|d0`, `em|${saved[0].id}|d3`, `em|${saved[0].id}|d7`].sort(),
    );
  });

  it('rejects an invalid quantity and a purchase date after expiry', async () => {
    await renderApp(<ProductForm />);
    await fireEvent.changeText(screen.getByLabelText('Product name, required'), 'Soap');
    await fireEvent.press(screen.getAllByLabelText('Other')[0]);
    await pickExpiry(new Date(2026, 10, 30, 12));
    await fireEvent.press(screen.getByTestId('more-details'));
    await fireEvent.changeText(screen.getByLabelText('Quantity'), 'lots');
    pickerControl.next = new Date(2026, 11, 25, 12);
    await fireEvent.press(screen.getByTestId('purchase-date-field'));
    await fireEvent.press(screen.getAllByTestId('date-picker-stub').at(-1)!);
    await fireEvent.press(screen.getByTestId('save-product'));
    expect(screen.getByText('Enter a number, for example 2 or 0.5.')).toBeTruthy();
    expect(screen.getByText('Purchase date cannot be after the expiry date.')).toBeTruthy();
  });

  it('prevents duplicate submissions from rapid double taps', async () => {
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const { productRepo, db } = await renderApp(<ProductForm />);
    const realRun = db.runAsync.bind(db);
    db.runAsync = async (sql, params) => {
      if (sql.startsWith('INSERT INTO products')) await new Promise((r) => setTimeout(r, 50)); // keep the first save in flight
      return realRun(sql, params);
    };
    await fireEvent.changeText(screen.getByLabelText('Product name, required'), 'Honey');
    await fireEvent.press(screen.getByLabelText('Groceries & food'));
    await pickExpiry(new Date(2027, 0, 15, 12));
    const save = screen.getByTestId('save-product');
    await fireEvent.press(save);
    await fireEvent.press(save);
    await fireEvent.press(save);
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
    expect(await productRepo.listAll()).toHaveLength(1);
    await waitFor(() => expect(screen.queryByText('Save product')).toBeTruthy());
  });

  it('keeps separate batches when saving and adding another', async () => {
    const { productRepo } = await renderApp(<ProductForm />);
    await fireEvent.changeText(screen.getByLabelText('Product name, required'), 'Rice');
    await fireEvent.press(screen.getByLabelText('Groceries & food'));
    await pickExpiry(new Date(2027, 0, 15, 12));
    await fireEvent.press(screen.getByText('Save and add another batch'));
    await waitFor(() => expect(screen.getByText(/Enter the next batch/)).toBeTruthy());
    expect(screen.getByLabelText('Product name, required').props.value).toBe('Rice');
    await pickExpiry(new Date(2027, 5, 1, 12));
    await fireEvent.press(screen.getByText('Save and add another batch'));
    await waitFor(async () => expect(await productRepo.listAll()).toHaveLength(2));
    const all = await productRepo.listAll();
    expect(all.map((p) => p.expiryDate)).toEqual(['2027-01-15', '2027-06-01']);
    expect(all[0].id).not.toBe(all[1].id);
  });

  it('asks for notification permission with an explanation after the first product', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const { notifications } = await renderApp(<ProductForm />, { permission: 'undetermined' });
    await fireEvent.changeText(screen.getByLabelText('Product name, required'), 'Tea');
    await fireEvent.press(screen.getByLabelText('Groceries & food'));
    await pickExpiry(new Date(2027, 0, 15, 12));
    await fireEvent.press(screen.getByTestId('save-product'));
    await waitFor(() => expect(alert).toHaveBeenCalled());
    const [title, message, buttons] = alert.mock.calls[0];
    expect(title).toMatch(/reminders/i);
    expect(message).toMatch(/without internet/);
    expect(notifications.requestCalls).toBe(0); // nothing requested until the user agrees
    await act(async () => buttons![1].onPress!());
    expect(notifications.requestCalls).toBe(1);
  });
});

describe('ProductForm — buying date default', () => {
  async function fillAndSave() {
    await fireEvent.changeText(screen.getByLabelText('Product name, required'), 'Tea');
    await fireEvent.press(screen.getByLabelText('Groceries & food'));
    await pickExpiry(new Date(2027, 0, 15, 12));
    await fireEvent.press(screen.getByTestId('save-product'));
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
  }

  it("defaults a new product's buying date to the device-local date, even just before midnight", async () => {
    const { productRepo } = await renderApp(<ProductForm />, {
      now: new Date(2026, 10, 5, 23, 59),
    });
    await fillAndSave();
    expect((await productRepo.listAll())[0].purchaseDate).toBe('2026-11-05');
  });

  it('lets the user pick a different buying date', async () => {
    const { productRepo } = await renderApp(<ProductForm />, { now: new Date(2026, 10, 5, 10) });
    await fireEvent.changeText(screen.getByLabelText('Product name, required'), 'Tea');
    await fireEvent.press(screen.getByLabelText('Groceries & food'));
    await pickExpiry(new Date(2027, 0, 15, 12));
    await fireEvent.press(screen.getByTestId('more-details'));
    pickerControl.next = new Date(2026, 10, 1, 12);
    await fireEvent.press(screen.getByTestId('purchase-date-field'));
    await fireEvent.press(screen.getAllByTestId('date-picker-stub').at(-1)!);
    await fireEvent.press(screen.getByTestId('save-product'));
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
    expect((await productRepo.listAll())[0].purchaseDate).toBe('2026-11-01');
  });

  it('keeps the saved buying date when editing', async () => {
    const withDate = makeProduct({ id: 'a', category: 'food', purchaseDate: '2026-09-09' });
    const r1 = await renderApp(<ProductForm />, {
      products: [withDate],
      params: { id: 'a' },
      now: new Date(2026, 10, 5, 10),
    });
    await fireEvent.press(screen.getByTestId('save-product'));
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
    expect((await r1.productRepo.getById('a'))?.purchaseDate).toBe('2026-09-09');
  });
});

describe('ProductForm — edit', () => {
  it('loads an existing product, saves changes and reschedules reminders', async () => {
    const p = makeProduct({ id: 'e1', name: 'Milk', category: 'food', expiryDate: '2026-11-20' });
    const { productRepo, notifications } = await renderApp(<ProductForm />, {
      products: [p],
      params: { id: 'e1' },
    });
    await waitFor(() => expect(notifications.store.size).toBe(3));
    expect(screen.getByLabelText('Product name, required').props.value).toBe('Milk');

    await fireEvent.changeText(screen.getByLabelText('Product name, required'), 'Oat milk');
    await pickExpiry(new Date(2026, 11, 5, 12));
    await fireEvent.press(screen.getByTestId('more-details'));
    await fireEvent.press(screen.getByLabelText('3 days before')); // untoggle
    await fireEvent.press(screen.getByTestId('save-product'));

    await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
    expect(await productRepo.getById('e1')).toMatchObject({
      name: 'Oat milk',
      expiryDate: '2026-12-05',
      reminderOffsets: [7, 0],
    });
    expect([...notifications.store.keys()].sort()).toEqual(['em|e1|d0', 'em|e1|d7']);
    expect(notifications.store.get('em|e1|d0')?.fireAt.getDate()).toBe(5);
    expect(notifications.store.get('em|e1|d0')?.title).toBe('Oat milk expires today');
  });

  it('can switch reminders off for a product', async () => {
    const { notifications } = await renderApp(<ProductForm />, {
      products: [makeProduct({ id: 'e2', expiryDate: '2026-11-20' })],
      params: { id: 'e2' },
    });
    await waitFor(() => expect(notifications.store.size).toBe(3));
    await fireEvent.press(screen.getByTestId('more-details'));
    await fireEvent(screen.getByLabelText('Remind me about this product'), 'valueChange', false);
    await fireEvent.press(screen.getByTestId('save-product'));
    await waitFor(() => expect(notifications.store.size).toBe(0));
  });
});
