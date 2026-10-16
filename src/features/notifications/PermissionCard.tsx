import React from 'react';
import { Linking } from 'react-native';

import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { AppText } from '@/components/Text';
import { useApp } from '@/features/app/AppProvider';
import { spacing } from '@/theme';

/** Explains why notifications are needed and lets the user grant them. Hidden when not relevant. */
export function PermissionCard() {
  const { permission, settings, requestNotificationPermission } = useApp();
  if (!settings.notificationsEnabled || permission === 'granted') return null;
  const denied = permission === 'denied';
  return (
    <Card style={{ gap: spacing.sm }} testID="permission-card">
      <AppText variant="subheading">Turn on expiry reminders</AppText>
      <AppText muted>
        {denied
          ? 'Notifications are blocked for ExpiryMate, so you will not get reminders. You can allow them in your phone settings.'
          : 'Allow notifications so ExpiryMate can remind you before products expire, even when the app is closed. Reminders are created on your phone and need no internet.'}
      </AppText>
      {denied ? (
        <Button
          title="Open phone settings"
          variant="secondary"
          onPress={() => void Linking.openSettings()}
        />
      ) : (
        <Button title="Allow notifications" onPress={() => void requestNotificationPermission()} />
      )}
    </Card>
  );
}
