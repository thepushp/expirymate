import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import type { NotificationAdapter, PermissionState } from './adapter';

export const CHANNEL_ID = 'expiry-reminders';

async function ensureChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
    name: 'Expiry reminders',
    description: 'Reminders before your products expire',
    // eslint-disable-next-line import/namespace -- enum re-exported from a types module the plugin can't follow
    importance: Notifications.AndroidImportance.DEFAULT,
  });
}

function toState(status: string): PermissionState {
  return status === 'granted' ? 'granted' : status === 'denied' ? 'denied' : 'undetermined';
}

export function configureForegroundNotifications(): void {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldPlaySound: false,
      shouldSetBadge: false,
      shouldShowBanner: true,
      shouldShowList: true,
    }),
  });
}

export function createExpoNotificationAdapter(): NotificationAdapter {
  return {
    async getPermission() {
      return toState((await Notifications.getPermissionsAsync()).status);
    },
    async requestPermission() {
      await ensureChannel(); // Android 13+ shows the prompt only once a channel exists.
      return toState((await Notifications.requestPermissionsAsync()).status);
    },
    async getScheduled() {
      const all = await Notifications.getAllScheduledNotificationsAsync();
      return all.map((n) => {
        const fp = (n.content.data as Record<string, unknown> | null | undefined)?.fingerprint;
        return { id: n.identifier, fingerprint: typeof fp === 'string' ? fp : null };
      });
    },
    async schedule(r) {
      await ensureChannel();
      await Notifications.scheduleNotificationAsync({
        identifier: r.id,
        content: {
          title: r.title,
          body: r.body,
          data: { productId: r.productId, fingerprint: r.fingerprint },
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: r.fireAt,
          channelId: CHANNEL_ID,
        },
      });
    },
    async cancel(id) {
      await Notifications.cancelScheduledNotificationAsync(id);
    },
  };
}
