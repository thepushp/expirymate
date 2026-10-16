import React from 'react';
import type { ColorValue } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { summarize } from '@/domain/status';
import { useApp } from '@/features/app/AppProvider';
import { useTheme } from '@/theme/useTheme';

type IconName = keyof typeof Ionicons.glyphMap;
const icon = (name: IconName, focused: IconName) =>
  function TabIcon({
    color,
    size,
    focused: f,
  }: {
    color: ColorValue;
    size: number;
    focused: boolean;
  }) {
    return <Ionicons name={f ? focused : name} size={size} color={color as string} />;
  };

export default function TabsLayout() {
  const { colors } = useTheme();
  const { t } = useTranslation('common');
  const { products, today, settings } = useApp();
  const expired = summarize(products, today, settings.warningDays, settings.lowStockThreshold)
    .expired.length;

  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
          minHeight: 60,
        },
        tabBarLabelStyle: { fontSize: 12, fontWeight: '600', marginBottom: 4 },
        headerStyle: { backgroundColor: colors.surface },
        headerTitleStyle: { color: colors.text, fontWeight: '700' },
        headerShadowVisible: false,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{ title: t('tabs.home'), tabBarIcon: icon('home-outline', 'home') }}
      />
      <Tabs.Screen
        name="inventory"
        options={{ title: t('tabs.inventory'), tabBarIcon: icon('list-outline', 'list') }}
      />
      <Tabs.Screen
        name="expired"
        options={{
          title: t('tabs.expired'),
          tabBarIcon: icon('alert-circle-outline', 'alert-circle'),
          tabBarBadge: expired > 0 ? expired : undefined,
          tabBarAccessibilityLabel:
            expired > 0 ? t('expiredBadge', { count: expired }) : t('tabs.expired'),
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{ title: t('tabs.settings'), tabBarIcon: icon('settings-outline', 'settings') }}
      />
    </Tabs>
  );
}
