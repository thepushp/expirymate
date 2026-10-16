import * as Notifications from 'expo-notifications';

import { createExpoNotificationAdapter } from '../expoAdapter';

jest.mock('expo-notifications', () => ({
  getPermissionsAsync: jest.fn(),
  requestPermissionsAsync: jest.fn(),
  setNotificationChannelAsync: jest.fn(),
  scheduleNotificationAsync: jest.fn(),
  cancelScheduledNotificationAsync: jest.fn(),
  getAllScheduledNotificationsAsync: jest.fn(),
  setNotificationHandler: jest.fn(),
  AndroidImportance: { DEFAULT: 3 },
  SchedulableTriggerInputTypes: { DATE: 'date' },
}));

const mocked = jest.mocked(Notifications);
const adapter = createExpoNotificationAdapter();
const perm = (status: string, canAskAgain: boolean) =>
  ({
    status,
    canAskAgain,
    granted: status === 'granted',
  }) as Notifications.NotificationPermissionsStatus;

describe('expo notification adapter', () => {
  it('maps permission responses; Android reports "denied" before the first prompt', async () => {
    mocked.getPermissionsAsync.mockResolvedValueOnce(perm('granted', true));
    expect(await adapter.getPermission()).toBe('granted');
    mocked.getPermissionsAsync.mockResolvedValueOnce(perm('denied', true));
    expect(await adapter.getPermission()).toBe('undetermined');
    mocked.getPermissionsAsync.mockResolvedValueOnce(perm('denied', false));
    expect(await adapter.getPermission()).toBe('denied');
    mocked.getPermissionsAsync.mockResolvedValueOnce(perm('undetermined', true));
    expect(await adapter.getPermission()).toBe('undetermined');
  });

  it('schedules with a stable identifier and a date trigger', async () => {
    const fireAt = new Date(2026, 10, 1, 9, 0);
    await adapter.schedule({
      id: 'em|p|d3',
      title: 't',
      body: 'b',
      fireAt,
      productId: 'p',
      fingerprint: 'f',
      channel: { name: 'n', description: 'd' },
    });
    expect(mocked.scheduleNotificationAsync).toHaveBeenCalledWith(
      expect.objectContaining({
        identifier: 'em|p|d3',
        content: expect.objectContaining({ data: { productId: 'p', fingerprint: 'f' } }),
        trigger: expect.objectContaining({ type: 'date', date: fireAt }),
      }),
    );
  });

  it('reads fingerprints back from scheduled notifications', async () => {
    mocked.getAllScheduledNotificationsAsync.mockResolvedValueOnce([
      { identifier: 'em|a|d0', content: { data: { fingerprint: 'x' } } },
      { identifier: 'other', content: { data: {} } },
    ] as never);
    expect(await adapter.getScheduled()).toEqual([
      { id: 'em|a|d0', fingerprint: 'x' },
      { id: 'other', fingerprint: null },
    ]);
  });
});
