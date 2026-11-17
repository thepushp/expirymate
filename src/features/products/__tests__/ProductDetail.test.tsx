import React from 'react';
import { Alert } from 'react-native';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';

import { makeProduct } from '@/test-utils/fixtures';
import { mockRouter } from '@/test-utils/router';
import { renderApp } from '@/test-utils/renderApp';
import { ProductDetail } from '../ProductDetail';

afterEach(() => jest.restoreAllMocks());

const base = {
  id: 'd1',
  name: 'Yogurt',
  brand: 'Acme',
  expiryDate: '2026-10-19',
  quantity: 4,
  unit: 'pieces',
  storageLocation: 'Refrigerator',
  notes: 'Top shelf',
};
const open = (extra = {}, opts = {}) =>
  renderApp(<ProductDetail />, {
    products: [makeProduct({ ...base, ...extra })],
    params: { id: 'd1' },
    ...opts,
  });

describe('ProductDetail', () => {
  it('shows all provided details and the status with text', async () => {
    await open({ purchaseDate: '2026-10-01' });
    expect(screen.getAllByText('Yogurt').length).toBeGreaterThan(0);
    expect(screen.getByText('Expires in 3 days')).toBeTruthy();
    expect(screen.getByText('19 Oct 2026')).toBeTruthy();
    expect(screen.getByText('4 pieces')).toBeTruthy();
    // Less important details stay tucked away until asked for.
    expect(screen.queryByText('Top shelf')).toBeNull();
    await fireEvent.press(screen.getByTestId('more-details'));
    expect(screen.getByText('1 Oct 2026')).toBeTruthy();
    expect(screen.getByText('Refrigerator')).toBeTruthy();
    expect(screen.getByText('Top shelf')).toBeTruthy();
    expect(
      screen.getByText(/7 days before, 3 days before, on the expiry day at 09:00/),
    ).toBeTruthy();
  });

  it('marks as consumed, cancels reminders, then can restore', async () => {
    const { productRepo, notifications } = await open();
    await waitFor(() => expect(notifications.store.size).toBeGreaterThan(0));
    await fireEvent.press(screen.getByText('Mark as consumed'));
    await waitFor(() => expect(screen.getByText('Consumed')).toBeTruthy());
    expect((await productRepo.getById('d1'))?.status).toBe('consumed');
    expect(notifications.store.size).toBe(0);

    await fireEvent.press(screen.getByText('Move back to inventory'));
    await waitFor(() => expect(screen.getByText(/Expires in 3 days/)).toBeTruthy());
    expect((await productRepo.getById('d1'))?.status).toBe('active');
    await waitFor(() => expect(notifications.store.size).toBeGreaterThan(0));
  });

  it('marks as discarded and cancels reminders', async () => {
    const { productRepo, notifications } = await open();
    await fireEvent.press(screen.getByText('Mark as discarded'));
    await waitFor(() => expect(screen.getByText('Discarded')).toBeTruthy());
    expect((await productRepo.getById('d1'))?.status).toBe('discarded');
    expect(notifications.store.size).toBe(0);
  });

  it('supports partial consumption and consumes the batch when used up', async () => {
    const { productRepo } = await open();
    await fireEvent.press(screen.getByText('Adjust quantity'));
    await fireEvent.changeText(screen.getByLabelText('Amount'), '1');
    await fireEvent.press(screen.getByText('Use this amount'));
    await waitFor(async () => expect((await productRepo.getById('d1'))?.quantity).toBe(3));
    expect((await productRepo.getById('d1'))?.status).toBe('active');

    await fireEvent.press(screen.getByText('Adjust quantity'));
    await fireEvent.changeText(screen.getByLabelText('Amount'), '10');
    await fireEvent.press(screen.getByText('Use this amount'));
    expect(screen.getByText('You only have 3 left.')).toBeTruthy();
    expect((await productRepo.getById('d1'))?.quantity).toBe(3);

    await fireEvent.changeText(screen.getByLabelText('Amount'), '3');
    await fireEvent.press(screen.getByText('Use this amount'));
    await waitFor(async () => expect((await productRepo.getById('d1'))?.status).toBe('consumed'));
    expect((await productRepo.getById('d1'))?.quantity).toBe(0);
  });

  it('sets an exact quantity', async () => {
    const { productRepo } = await open();
    await fireEvent.press(screen.getByText('Adjust quantity'));
    await fireEvent.changeText(screen.getByLabelText('Amount'), '12');
    await fireEvent.press(screen.getByText('Set quantity to this amount'));
    await waitFor(async () => expect((await productRepo.getById('d1'))?.quantity).toBe(12));
  });

  it('asks for confirmation before deleting, and deleting removes reminders', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const { productRepo, notifications } = await open();
    await waitFor(() => expect(notifications.store.size).toBeGreaterThan(0));
    await fireEvent.press(screen.getByText('Delete product'));
    expect(alert).toHaveBeenCalledTimes(1);
    expect(await productRepo.getById('d1')).not.toBeNull(); // nothing happens until confirmed

    const buttons = alert.mock.calls[0][2]!;
    expect(buttons.map((b) => b.text)).toEqual(['Cancel', 'Delete']);
    await act(async () => buttons[1].onPress!());
    expect(await productRepo.getById('d1')).toBeNull();
    expect(notifications.store.size).toBe(0);
    expect(mockRouter.back).toHaveBeenCalled();
  });

  it('shows a clear message for a product that does not exist', async () => {
    await renderApp(<ProductDetail />, { params: { id: 'missing' } });
    expect(screen.getByText('Product not found')).toBeTruthy();
  });

  it('opens edit and add-batch forms', async () => {
    await open();
    await fireEvent.press(screen.getByText('Edit product'));
    expect(mockRouter.push).toHaveBeenCalledWith({
      pathname: '/product/form',
      params: { id: 'd1' },
    });
    await fireEvent.press(screen.getByText('Add another batch'));
    expect(mockRouter.push).toHaveBeenCalledWith({
      pathname: '/product/form',
      params: { copyFrom: 'd1' },
    });
  });

  it('explains that reminders are off for a product', async () => {
    await open({ remindersEnabled: false });
    await fireEvent.press(screen.getByTestId('more-details'));
    expect(screen.getByText('Reminders are off for this product.')).toBeTruthy();
  });
});
