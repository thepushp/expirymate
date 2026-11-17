import React from 'react';
import { fireEvent, screen } from '@testing-library/react-native';

import { makeProduct } from '@/test-utils/fixtures';
import { renderApp } from '@/test-utils/renderApp';
import { ExpiredList } from '../ExpiredList';
import { Inventory } from '../Inventory';

const products = [
  makeProduct({
    id: 'milk',
    name: 'Milk',
    brand: 'Amul',
    category: 'food',
    expiryDate: '2026-10-18',
  }),
  makeProduct({ id: 'aspirin', name: 'Aspirin', category: 'medicine', expiryDate: '2026-10-01' }),
  makeProduct({ id: 'rice', name: 'Rice', category: 'food', expiryDate: '2027-03-01' }),
  makeProduct({
    id: 'jam',
    name: 'Jam',
    category: 'food',
    expiryDate: '2026-09-01',
    status: 'consumed',
  }),
];
const listed = () =>
  screen.queryAllByTestId(/^product-/).map((n) => n.props.testID.replace('product-', ''));

describe('Inventory', () => {
  it('lists active products by nearest expiry', async () => {
    await renderApp(<Inventory />, { products });
    expect(listed()).toEqual(['aspirin', 'milk', 'rice']);
  });

  it('searches by name or brand', async () => {
    await renderApp(<Inventory />, { products });
    await fireEvent.changeText(screen.getByTestId('search-input'), 'amul');
    expect(listed()).toEqual(['milk']);
    await fireEvent.changeText(screen.getByTestId('search-input'), 'zzz');
    expect(screen.getByText('No matches')).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('search-input'), '');
    expect(listed()).toHaveLength(3);
  });

  it('keeps filters out of the way until the filter button is opened', async () => {
    await renderApp(<Inventory />, { products });
    expect(screen.queryByLabelText('Medicines')).toBeNull();
    expect(screen.queryByLabelText('Nearest expiry')).toBeNull();
    await fireEvent.press(screen.getByTestId('filter-button'));
    expect(screen.getByLabelText('Medicines')).toBeTruthy();
    expect(screen.getByLabelText('Nearest expiry')).toBeTruthy();
  });

  it('filters by category, status and sorts, and shows how many filters are active', async () => {
    await renderApp(<Inventory />, { products });
    expect(screen.getByLabelText('Filters')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('filter-button'));
    await fireEvent.press(screen.getByLabelText('Medicines'));
    expect(listed()).toEqual(['aspirin']);
    await fireEvent.press(screen.getByLabelText('All categories'));
    await fireEvent.press(screen.getByLabelText('Expiring soon'));
    expect(listed()).toEqual(['milk']);
    await fireEvent.press(screen.getByLabelText('Expired'));
    expect(listed()).toEqual(['aspirin']);
    await fireEvent.press(screen.getByLabelText('All'));
    await fireEvent.press(screen.getByLabelText('Name'));
    expect(listed()).toEqual(['aspirin', 'milk', 'rice']);
    expect(screen.getByLabelText('Filters, 1 active')).toBeTruthy(); // only the sort differs now

    await fireEvent.press(screen.getByLabelText('Medicines'));
    expect(screen.getByLabelText('Filters, 2 active')).toBeTruthy();
    await fireEvent.press(screen.getByText('Reset'));
    expect(listed()).toEqual(['aspirin', 'milk', 'rice']);
    expect(screen.getByLabelText('Filters')).toBeTruthy(); // everything back to the defaults
  });

  it('shows consumed and discarded history separately', async () => {
    await renderApp(<Inventory />, { products });
    await fireEvent.press(screen.getByTestId('filter-button'));
    await fireEvent.press(screen.getByLabelText('Consumed'));
    expect(listed()).toEqual(['jam']);
    await fireEvent.press(screen.getByLabelText('Discarded'));
    expect(screen.getByText('Nothing discarded yet')).toBeTruthy();
  });

  it('shows an empty state when there is nothing', async () => {
    await renderApp(<Inventory />);
    expect(screen.getByText('Your inventory is empty')).toBeTruthy();
  });

  it('stays usable with a large household inventory', async () => {
    const many = Array.from({ length: 600 }, (_, i) =>
      makeProduct({ name: `Item ${i}`, expiryDate: '2027-01-01' }),
    );
    await renderApp(<Inventory />, { products: many });
    await fireEvent.changeText(screen.getByTestId('search-input'), 'Item 599');
    expect(listed()).toHaveLength(1);
  });
});

describe('Inventory opened from a Home tile', () => {
  // The Inventory tab is created the first time it is visited, with the tile's filter already in its params.
  it.each([
    ['expired', ['aspirin']],
    ['soon', ['milk']],
    ['all', ['aspirin', 'milk', 'rice']],
  ])('applies the "%s" filter the very first time the screen opens', async (status, expected) => {
    await renderApp(<Inventory />, { products, params: { status, k: '1' } });
    expect(listed()).toEqual(expected);
  });

  it('ignores a status it does not know', async () => {
    await renderApp(<Inventory />, { products, params: { status: 'bogus', k: '1' } });
    expect(listed()).toEqual(['aspirin', 'milk', 'rice']);
  });
});

describe('ExpiredList', () => {
  it('shows only expired active products and lets the user clear them', async () => {
    const { productRepo, notifications } = await renderApp(<ExpiredList />, { products });
    expect(listed()).toEqual(['aspirin']);
    expect(screen.getByText(/cannot tell whether a product is still safe/)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Mark Aspirin as discarded'));
    expect(screen.getByText('Nothing has expired')).toBeTruthy();
    expect((await productRepo.getById('aspirin'))?.status).toBe('discarded');
    expect(notifications.store.has('em|aspirin|d0')).toBe(false);
  });

  it('shows an empty state', async () => {
    await renderApp(<ExpiredList />);
    expect(screen.getByText('Nothing has expired')).toBeTruthy();
  });
});
