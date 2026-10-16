import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import type { ChannelInfo, NotificationAdapter, PermissionState } from './adapter';

export const CHANNEL_ID = 'expiry-reminders';

async function ensureChannel(channel: ChannelInfo): Promise<void> {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
    name: channel.name,
    description: channel.description,
    // eslint-disable-next-line import/namespace -- enum re-exported from a types module the plugin can't follow
    importance: Notifications.AndroidImportance.DEFAULT,
  });
}

/** Android reports "denied" before the first prompt; if we can still ask, treat it as not yet requested. */
function toState(r: { status: string; canAskAgain: boolean }): PermissionState {
  if (r.status === 'granted') return 'granted';
  if (r.status === 'denied' && !r.canAskAgain) return 'denied';
  return 'undetermined';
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
      return toState(await Notifications.getPermissionsAsync());
    },
    async requestPermission(channel) {
      await ensureChannel(channel); // Android 13+ shows the prompt only once a channel exists.
      return toState(await Notifications.requestPermissionsAsync());
    },
    async getScheduled() {
      const all = await Notifications.getAllScheduledNotificationsAsync();
      return all.map((n) => {
        const fp = (n.content.data as Record<string, unknown> | null | undefined)?.fingerprint;
        return { id: n.identifier, fingerprint: typeof fp === 'string' ? fp : null };
      });
    },
    async schedule(r) {
      await ensureChannel(r.channel);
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
