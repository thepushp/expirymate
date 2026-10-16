import { useEffect, useRef } from 'react';
import * as Notifications from 'expo-notifications';
import { useRouter } from 'expo-router';

/** Opens the product when the user taps a reminder, including when the tap launched the app. */
export function useNotificationNavigation(ready: boolean) {
  const router = useRouter();
  const response = Notifications.useLastNotificationResponse();
  const handled = useRef<string | null>(null);

  useEffect(() => {
    if (!ready || !response) return;
    const key = response.notification.request.identifier;
    if (handled.current === key) return;
    handled.current = key;
    const productId = (
      response.notification.request.content.data as Record<string, unknown> | undefined
    )?.productId;
    if (typeof productId === 'string') {
      router.push({ pathname: '/product/[id]', params: { id: productId } });
    }
  }, [ready, response, router]);
}
