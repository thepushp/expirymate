import React from 'react';
import { fireEvent, screen } from '@testing-library/react-native';

import { makeProduct } from '@/test-utils/fixtures';
import { mockRouter } from '@/test-utils/router';
import { renderApp } from '@/test-utils/renderApp';
import { Dashboard } from '../Dashboard';

describe('Dashboard', () => {
  it('shows a helpful empty state for first-time users', async () => {
    await renderApp(<Dashboard />);
    expect(screen.getByText('Start tracking')).toBeTruthy();
    await fireEvent.press(screen.getByText('Add product'));
    expect(mockRouter.push).toHaveBeenCalledWith('/product/form');
  });

  it('shows the four summary tiles and a greeting with how many items need attention', async () => {
    await renderApp(<Dashboard />, {
      products: [
        makeProduct({ name: 'Expired milk', expiryDate: '2026-10-10' }),
        makeProduct({ name: 'Soon bread', expiryDate: '2026-10-18' }),
        makeProduct({ name: 'Today pill', expiryDate: '2026-10-16' }),
        makeProduct({ name: 'Far rice', expiryDate: '2027-05-01', quantity: 1, unit: 'kg' }),
        makeProduct({ name: 'Eaten', expiryDate: '2026-10-17', status: 'consumed' }),
      ],
    });
    expect(screen.getByText(/^Good (morning|afternoon|evening)$/)).toBeTruthy();
    // expired (1) + expiring soon or today (2)
    expect(screen.getByText('3 items need your attention')).toBeTruthy();
    expect(screen.getByLabelText('Active products: 4')).toBeTruthy();
    expect(screen.getByLabelText('Expiring in 7 days: 2')).toBeTruthy();
    expect(screen.getByLabelText('Expired: 1')).toBeTruthy();
    expect(screen.getByLabelText('Low stock: 1')).toBeTruthy();
  });

  it('says all is well when nothing needs attention', async () => {
    await renderApp(<Dashboard />, {
      products: [makeProduct({ name: 'Far rice', expiryDate: '2027-05-01' })],
    });
    expect(screen.getByText('All good. Nothing is expiring soon.')).toBeTruthy();
    expect(screen.getByLabelText('Expired: 0')).toBeTruthy();
  });

  it('lists upcoming items by urgency with text status labels, excluding expired and consumed', async () => {
    await renderApp(<Dashboard />, {
      products: [
        makeProduct({ name: 'Far rice', expiryDate: '2027-05-01' }),
        makeProduct({ name: 'Soon bread', expiryDate: '2026-10-18' }),
        makeProduct({ name: 'Today pill', expiryDate: '2026-10-16' }),
        makeProduct({ name: 'Expired milk', expiryDate: '2026-10-10' }),
        makeProduct({ name: 'Eaten', expiryDate: '2026-10-17', status: 'consumed' }),
      ],
    });
    const names = screen
      .getAllByLabelText(/Open details/)
      .map((n) => n.props.accessibilityLabel.split('.')[0]);
    expect(names).toEqual(['Today pill', 'Soon bread', 'Far rice']);
    expect(screen.getByText('Expires today')).toBeTruthy();
    expect(screen.getByText('Expires in 2 days')).toBeTruthy();
    expect(screen.queryByText('Eaten')).toBeNull();
    await fireEvent.press(screen.getByTestId('tile-expired'));
    expect(mockRouter.push).toHaveBeenCalledWith('/expired');
  });

  it('opens a product from the list and the add screen from the button', async () => {
    await renderApp(<Dashboard />, {
      products: [makeProduct({ id: 'x1', name: 'Honey', expiryDate: '2026-10-20' })],
    });
    await fireEvent.press(screen.getByTestId('product-x1'));
    expect(mockRouter.push).toHaveBeenCalledWith({
      pathname: '/product/[id]',
      params: { id: 'x1' },
    });
    await fireEvent.press(screen.getByLabelText('Add product'));
    expect(mockRouter.push).toHaveBeenCalledWith('/product/form');
  });

  it('opens the matching list when a tile or "See all" is tapped', async () => {
    await renderApp(<Dashboard />, {
      products: [makeProduct({ name: 'Rice', expiryDate: '2027-05-01', quantity: 1, unit: 'kg' })],
    });
    const opened = (status: string) =>
      expect(mockRouter.push).toHaveBeenLastCalledWith({
        pathname: '/inventory',
        params: expect.objectContaining({ status }),
      });
    await fireEvent.press(screen.getByTestId('tile-active'));
    opened('all');
    await fireEvent.press(screen.getByTestId('tile-soon'));
    opened('soon');
    await fireEvent.press(screen.getByTestId('tile-low'));
    opened('low');
    await fireEvent.press(screen.getByLabelText('See all products'));
    opened('all');
  });

  it('prompts for notification permission with an explanation, and hides the prompt once allowed', async () => {
    const { notifications } = await renderApp(<Dashboard />, {
      permission: 'undetermined',
      products: [makeProduct({ expiryDate: '2026-12-01' })],
    });
    expect(screen.getByText(/heads-up before things expire/)).toBeTruthy();
    await fireEvent.press(screen.getByText('Allow notifications'));
    expect(notifications.requestCalls).toBe(1);
    expect(screen.queryByTestId('permission-card')).toBeNull();
    expect(notifications.store.size).toBeGreaterThan(0);
  });

  it('handles denied permission gracefully without scheduling', async () => {
    const { notifications } = await renderApp(<Dashboard />, {
      permission: 'denied',
      products: [makeProduct({ expiryDate: '2026-12-01' })],
    });
    expect(screen.getByText(/blocked/i)).toBeTruthy();
    expect(screen.getByText('Open phone settings')).toBeTruthy();
    expect(notifications.store.size).toBe(0);
  });
});
