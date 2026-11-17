import React from 'react';
import { Linking } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { AppText } from '@/components/Text';
import { useApp } from '@/features/app/AppProvider';
import { spacing } from '@/theme';
import { useTheme } from '@/theme/useTheme';

/** Explains why notifications are needed and lets the user grant them. Hidden when not relevant. */
export function PermissionCard() {
  const { t } = useTranslation(['dashboard', 'common']);
  const { colors } = useTheme();
  const { permission, settings, requestNotificationPermission } = useApp();
  if (!settings.notificationsEnabled || permission === 'granted') return null;
  const denied = permission === 'denied';
  return (
    <Card
      style={{
        gap: spacing.sm,
        backgroundColor: colors.primarySoft,
        borderColor: colors.primarySoft,
      }}
      testID="permission-card"
    >
      <AppText variant="subheading">{t('dashboard:permission.title')}</AppText>
      <AppText muted>
        {denied ? t('dashboard:permission.blocked') : t('dashboard:permission.ask')}
      </AppText>
      {denied ? (
        <Button
          title={t('common:actions.openSettings')}
          variant="secondary"
          onPress={() => void Linking.openSettings()}
        />
      ) : (
        <Button
          title={t('dashboard:permission.allow')}
          onPress={() => void requestNotificationPermission()}
        />
      )}
    </Card>
  );
}
