import React from 'react';
import { Alert } from 'react-native';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';

import { SettingsRepository } from '@/database/repositories/settingsRepository';
import { createBackup } from '@/domain/importExport';
import { makeProduct, NOW } from '@/test-utils/fixtures';
import { renderApp } from '@/test-utils/renderApp';
import { Settings } from '../Settings';

afterEach(() => jest.restoreAllMocks());
const openData = async () => {
  if (!screen.queryByText('Import backup (JSON)'))
    await fireEvent.press(screen.getByTestId('data-section'));
};
const alertButtons = (alert: jest.SpyInstance) =>
  alert.mock.calls.at(-1)![2] as { text: string; onPress?: () => void }[];

describe('Settings', () => {
  it('turns reminders off and on, cancelling and restoring schedules', async () => {
    const { notifications, db } = await renderApp(<Settings />, {
      products: [makeProduct({ expiryDate: '2026-12-01' })],
    });
    await waitFor(() => expect(notifications.store.size).toBe(3));
    await fireEvent(screen.getByTestId('notifications-switch'), 'valueChange', false);
    await waitFor(() => expect(notifications.store.size).toBe(0));
    expect((await new SettingsRepository(db).get()).notificationsEnabled).toBe(false);
    await fireEvent(screen.getByTestId('notifications-switch'), 'valueChange', true);
    await waitFor(() => expect(notifications.store.size).toBe(3));
  });

  it('changes the warning period and persists it', async () => {
    const { db } = await renderApp(<Settings />);
    await fireEvent.press(screen.getByLabelText('Increase Warning period'));
    await waitFor(() => expect(screen.getByText(/^8 days/)).toBeTruthy());
    expect((await new SettingsRepository(db).get()).warningDays).toBe(8);
  });

  it('changes default reminder days and the theme', async () => {
    const { db } = await renderApp(<Settings />);
    await fireEvent.press(screen.getByTestId('default-days'));
    await fireEvent.press(screen.getByLabelText('3 days before'));
    await waitFor(async () =>
      expect((await new SettingsRepository(db).get()).defaultReminderOffsets).toEqual([7, 0]),
    );
    await fireEvent.press(screen.getByLabelText('Dark'));
    await waitFor(async () => expect((await new SettingsRepository(db).get()).theme).toBe('dark'));
  });

  it('enables limited overdue repeats only on request', async () => {
    const { notifications, db } = await renderApp(<Settings />, {
      products: [makeProduct({ id: 'o', expiryDate: '2026-10-14', reminderOffsets: [] })],
    });
    expect(notifications.store.size).toBe(0);
    await fireEvent(screen.getByTestId('overdue-switch'), 'valueChange', true);
    await waitFor(() => expect(notifications.store.size).toBe(2));
    expect((await new SettingsRepository(db).get()).overdueRepeat).toBe(true);
  });

  it('explains local-only storage', async () => {
    await renderApp(<Settings />);
    await fireEvent.press(screen.getByTestId('data-section'));
    expect(screen.getByText(/stored only on this phone/)).toBeTruthy();
    expect(screen.getByText(/no automatic sync/)).toBeTruthy();
  });
});

describe('Settings — export and import', () => {
  it('exports JSON and CSV', async () => {
    const { files } = await renderApp(<Settings />, {
      products: [makeProduct({ name: 'Milk', expiryDate: '2026-12-01' })],
    });
    await fireEvent.press(screen.getByTestId('data-section'));
    await fireEvent.press(screen.getByText('Export backup (JSON)'));
    await fireEvent.press(screen.getByText('Export spreadsheet (CSV)'));
    await waitFor(() => expect(files.exported).toHaveLength(2));
    expect(files.exported[0]).toMatchObject({
      name: 'expirymate-2026-10-16.json',
      mimeType: 'application/json',
    });
    expect(JSON.parse(files.exported[0].content).products[0].name).toBe('Milk');
    expect(files.exported[1].content.split('\r\n')[0]).toContain('expiry_date');
  });

  it('imports new products after confirmation', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const { files, productRepo } = await renderApp(<Settings />);
    files.nextPick = {
      name: 'b.json',
      text: JSON.stringify(
        createBackup([makeProduct({ id: 'n1', expiryDate: '2026-12-01' })], NOW),
      ),
    };
    await openData();
    await fireEvent.press(screen.getByText('Import backup (JSON)'));
    await waitFor(() => expect(alert).toHaveBeenCalled());
    expect(await productRepo.listAll()).toHaveLength(0); // nothing changes before confirming
    await act(async () => alertButtons(alert).find((b) => b.text === 'Import')!.onPress!());
    expect((await productRepo.listAll()).map((p) => p.id)).toEqual(['n1']);
  });

  it('never overwrites existing products unless the user chooses to', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const local = makeProduct({ id: 'same', name: 'Local name', expiryDate: '2026-12-01' });
    const { files, productRepo } = await renderApp(<Settings />, { products: [local] });
    const incoming = [
      { ...local, name: 'File name' },
      makeProduct({ id: 'fresh', expiryDate: '2026-12-02' }),
    ];
    files.nextPick = { name: 'b.json', text: JSON.stringify(createBackup(incoming, NOW)) };
    await openData();
    await fireEvent.press(screen.getByText('Import backup (JSON)'));
    await waitFor(() => expect(alert).toHaveBeenCalled());
    expect(alert.mock.calls[0][1]).toMatch(/1 already exist/);

    await act(async () => alertButtons(alert).find((b) => b.text === 'Add new only')!.onPress!());
    expect((await productRepo.getById('same'))?.name).toBe('Local name');
    expect(await productRepo.getById('fresh')).not.toBeNull();

    files.nextPick = { name: 'b.json', text: JSON.stringify(createBackup(incoming, NOW)) };
    await openData();
    await fireEvent.press(screen.getByText('Import backup (JSON)'));
    await waitFor(() => expect(alert.mock.calls.length).toBeGreaterThan(2));
    const replace = alertButtons(alert).find((b) => b.text.startsWith('Replace'))!;
    expect(replace).toBeTruthy();
    await act(async () => replace.onPress!());
    expect((await productRepo.getById('same'))?.name).toBe('File name');
  });

  it('rejects invalid files with a clear message and changes nothing', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const { files, productRepo } = await renderApp(<Settings />, {
      products: [makeProduct({ expiryDate: '2026-12-01' })],
    });
    files.nextPick = { name: 'x.json', text: '{ definitely not json' };
    await openData();
    await fireEvent.press(screen.getByText('Import backup (JSON)'));
    await waitFor(() =>
      expect(alert).toHaveBeenCalledWith(
        'Cannot import this file',
        expect.stringContaining('not valid JSON'),
      ),
    );
    files.nextPick = { name: 'x.json', text: JSON.stringify({ hello: 'world' }) };
    await openData();
    await fireEvent.press(screen.getByText('Import backup (JSON)'));
    await waitFor(() =>
      expect(alert).toHaveBeenCalledWith(
        'Cannot import this file',
        'This file is not an ExpiryMate backup.',
      ),
    );
    expect(await productRepo.listAll()).toHaveLength(1);
  });

  it('does nothing when the picker is cancelled', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await renderApp(<Settings />);
    await openData();
    await fireEvent.press(screen.getByText('Import backup (JSON)'));
    expect(alert).not.toHaveBeenCalled();
  });
});
