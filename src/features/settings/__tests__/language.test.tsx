import React from 'react';
import { Alert, Pressable, Text } from 'react-native';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';

import { SettingsRepository } from '@/database/repositories/settingsRepository';
import { Dashboard } from '@/features/dashboard/Dashboard';
import { useApp } from '@/features/app/AppProvider';
import { ExpiredList } from '@/features/inventory/ExpiredList';
import { Inventory } from '@/features/inventory/Inventory';
import { ProductDetail } from '@/features/products/ProductDetail';
import { ProductForm } from '@/features/products/ProductForm';
import { createMigratedTestDb } from '@/test-utils/testDb';
import { makeProduct } from '@/test-utils/fixtures';
import { renderApp } from '@/test-utils/renderApp';
import { Settings } from '../Settings';

const KEY_LIKE = /\b(common|dashboard|inventory|products|scan|settings|notifications):[A-Za-z_.]+/;

function allText(): string {
  const texts: string[] = [];
  const collect = (node: { children?: unknown[]; props?: { children?: unknown } }) => {
    for (const c of node.children ?? []) {
      if (typeof c === 'string') texts.push(c);
      else collect(c as never);
    }
  };
  collect(screen.toJSON() as never);
  return texts.join(' | ');
}

function LangSwitch() {
  const app = useApp();
  return (
    <Pressable testID="to-hindi" onPress={() => void app.updateSettings({ language: 'hi' })}>
      <Text>go</Text>
    </Pressable>
  );
}

const products = [
  makeProduct({
    id: 'a',
    name: 'Milk',
    expiryDate: '2026-10-18',
    quantity: 2,
    unit: 'packets',
    storageLocation: 'Refrigerator',
  }),
  makeProduct({ id: 'b', name: 'Old yogurt', expiryDate: '2026-10-10' }),
];

describe('language detection', () => {
  it('uses Hindi on a Hindi device when nothing was chosen', async () => {
    await renderApp(<Dashboard />, { deviceLanguages: ['hi-IN', 'en-IN'] });
    expect(screen.getByText('सामान जोड़ें')).toBeTruthy();
  });
  it('falls back to English for unsupported device languages', async () => {
    await renderApp(<Dashboard />, { deviceLanguages: ['fr-FR'] });
    expect(screen.getByText('Add product')).toBeTruthy();
  });
  it('a saved choice beats the device language', async () => {
    await renderApp(<Dashboard />, { deviceLanguages: ['hi-IN'], settings: { language: 'en' } });
    expect(screen.getByText('Add product')).toBeTruthy();
  });
});

describe('switching language in Settings', () => {
  it('changes visible text immediately, persists the choice, and survives a restart', async () => {
    const db = await createMigratedTestDb();
    await renderApp(<Settings />, { db });
    expect(screen.getByText('Reminders')).toBeTruthy();
    expect(screen.getByTestId('language-en').props.accessibilityState.selected).toBe(true);
    await fireEvent.press(screen.getByTestId('language-hi'));
    await waitFor(() => expect(screen.getByText('रिमाइंडर')).toBeTruthy());
    expect(screen.queryByText('Reminders')).toBeNull();
    expect(screen.getByTestId('language-hi').props.accessibilityState.selected).toBe(true);
    expect((await new SettingsRepository(db).get()).language).toBe('hi');

    await screen.unmount(); // "app restart": a brand new provider on the same database
    await renderApp(<Settings />, { db, deviceLanguages: ['en-US'] });
    expect(screen.getByText('रिमाइंडर')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('language-en'));
    await waitFor(() => expect(screen.getByText('Reminders')).toBeTruthy());
  });

  it('shows language names in their own script', async () => {
    await renderApp(<Settings />);
    expect(screen.getByLabelText('Language: English')).toBeTruthy();
    expect(screen.getByLabelText('Language: हिंदी')).toBeTruthy();
  });

  it('keeps unsaved form values when the language changes, and the form becomes Hindi', async () => {
    await renderApp(
      <>
        <LangSwitch />
        <ProductForm />
      </>,
    );
    await fireEvent.changeText(screen.getByLabelText('Product name, required'), 'My milk');
    await fireEvent.press(screen.getByLabelText('Groceries & food'));
    await fireEvent.press(screen.getByTestId('more-details'));
    await fireEvent.changeText(screen.getByLabelText('Quantity'), '3');
    await fireEvent.press(screen.getByText('packets'));
    await fireEvent.press(screen.getByTestId('to-hindi'));
    await waitFor(() => expect(screen.getByText('बारकोड स्कैन करें')).toBeTruthy());
    expect(screen.getByLabelText('सामान का नाम, ज़रूरी').props.value).toBe('My milk');
    expect(screen.getByLabelText('मात्रा').props.value).toBe('3');
    expect(screen.getByLabelText('इकाई').props.value).toBe('पैकेट'); // shown in Hindi, stored as "packets"
    expect(screen.getByLabelText('किराना और खाने का सामान').props.accessibilityState.selected).toBe(
      true,
    );
  });

  it('re-schedules pending reminders in the new language without duplicates', async () => {
    const { notifications } = await renderApp(
      <>
        <LangSwitch />
        <Dashboard />
      </>,
      { products: [makeProduct({ id: 'r', name: 'Milk', expiryDate: '2026-11-01' })] },
    );
    await waitFor(() => expect(notifications.store.size).toBe(3));
    expect(notifications.store.get('em|r|d0')?.title).toBe('Milk expires today');
    expect(notifications.store.get('em|r|d0')?.channel.name).toBe('Expiry reminders');
    await fireEvent.press(screen.getByTestId('to-hindi'));
    await waitFor(() =>
      expect(notifications.store.get('em|r|d0')?.title).toBe('Milk आज समाप्त हो रहा है'),
    );
    expect(notifications.store.size).toBe(3);
    expect(notifications.store.get('em|r|d0')?.body).toContain('1 नव॰ 2026');
    expect(notifications.store.get('em|r|d0')?.channel.name).toBe('समाप्ति की सूचनाएँ');
    expect([...notifications.store.keys()].sort()).toEqual(['em|r|d0', 'em|r|d3', 'em|r|d7']);
  });
});

describe('every primary screen renders in Hindi without raw keys', () => {
  const hi = { settings: { language: 'hi' as const }, products };

  it('dashboard', async () => {
    await renderApp(<Dashboard />, hi);
    expect(screen.getByText('शुभ प्रभात')).toBeTruthy(); // the fixed test clock is in the morning
    expect(screen.getByText('2 सामान पर आपका ध्यान चाहिए')).toBeTruthy();
    expect(screen.getByLabelText('कुल सामान: 2')).toBeTruthy();
    expect(screen.getByText('जल्द समाप्त होने वाला')).toBeTruthy();
    expect(
      screen.getByText(
        'कल समाप्त होगा'.replace('कल', '2 दिन में').replace(' समाप्त होगा', ' समाप्त होगा'),
      ),
    ).toBeTruthy();
    expect(allText()).not.toMatch(KEY_LIKE);
  });

  it('inventory and expired', async () => {
    await renderApp(<Inventory />, hi);
    expect(screen.getByPlaceholderText('नाम या ब्रांड से खोजें')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('filter-button'));
    expect(screen.getByLabelText('सभी श्रेणियाँ')).toBeTruthy();
    expect(screen.getAllByText('2 सामान').length).toBeGreaterThan(0);
    expect(screen.getByText('18 अक्टू॰ 2026', { exact: false })).toBeTruthy();
    expect(allText()).not.toMatch(KEY_LIKE);
    await screen.unmount();
    await renderApp(<ExpiredList />, hi);
    expect(screen.getByText('6 दिन पहले समाप्त हुआ')).toBeTruthy();
    expect(screen.getByLabelText('Old yogurt को फेंका हुआ चिह्नित करें')).toBeTruthy();
    expect(allText()).not.toMatch(KEY_LIKE);
  });

  it('product detail, form and settings', async () => {
    await renderApp(<ProductDetail />, { ...hi, params: { id: 'a' } });
    expect(screen.getByText('इस्तेमाल हो गया चिह्नित करें')).toBeTruthy();
    expect(screen.getByText('2 पैकेट')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('more-details'));
    expect(screen.getByText('फ़्रिज')).toBeTruthy();
    expect(screen.getByText(/7 दिन पहले, 3 दिन पहले, समाप्ति के दिन, समय 09:00/)).toBeTruthy();
    expect(allText()).not.toMatch(KEY_LIKE);
    await screen.unmount();

    await renderApp(<ProductForm />, hi);
    await fireEvent.press(screen.getByTestId('save-product'));
    expect(screen.getByText('सामान का नाम लिखें।')).toBeTruthy();
    expect(screen.getByText('श्रेणी चुनें।')).toBeTruthy();
    expect(screen.getByText(/समाप्ति तिथि चुनें/)).toBeTruthy();
    expect(screen.getByTestId('scan-barcode')).toBeTruthy();
    expect(allText()).not.toMatch(KEY_LIKE);
    await screen.unmount();

    await renderApp(<Settings />, hi);
    expect(screen.getByText('फ़ोन की अनुमति: फ़ोन से मिल गई है')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('data-section'));
    expect(
      screen.getByText('सारा डेटा सिर्फ़ इसी फ़ोन में रहता है', { exact: false }),
    ).toBeTruthy();
    expect(allText()).not.toMatch(KEY_LIKE);
  });

  it('product-detail actions work in Hindi', async () => {
    const { productRepo } = await renderApp(<ProductDetail />, { ...hi, params: { id: 'a' } });
    await fireEvent.press(screen.getByText('फेंका हुआ चिह्नित करें'));
    await waitFor(async () => expect((await productRepo.getById('a'))?.status).toBe('discarded'));
    expect(screen.getByText('फेंक दिया')).toBeTruthy();
  });

  it('import/export feedback is localized', async () => {
    const { files } = await renderApp(<Settings />, hi);
    await fireEvent.press(screen.getByTestId('data-section'));
    files.nextPick = { name: 'x.json', text: 'not json' };
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await fireEvent.press(screen.getByText('बैकअप डालें (JSON)'));
    await waitFor(() =>
      expect(alert).toHaveBeenCalledWith(
        'यह फ़ाइल नहीं डाली जा सकती',
        expect.stringContaining('सही JSON नहीं'),
      ),
    );
    alert.mockRestore();
    await act(async () => {});
  });
});
