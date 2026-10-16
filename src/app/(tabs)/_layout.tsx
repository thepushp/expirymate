import React from 'react';
import type { ColorValue } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';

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
        options={{ title: 'Home', tabBarIcon: icon('home-outline', 'home') }}
      />
      <Tabs.Screen
        name="inventory"
        options={{ title: 'Inventory', tabBarIcon: icon('list-outline', 'list') }}
      />
      <Tabs.Screen
        name="expired"
        options={{
          title: 'Expired',
          tabBarIcon: icon('alert-circle-outline', 'alert-circle'),
          tabBarBadge: expired > 0 ? expired : undefined,
          tabBarAccessibilityLabel: expired > 0 ? `Expired, ${expired} products` : 'Expired',
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{ title: 'Settings', tabBarIcon: icon('settings-outline', 'settings') }}
      />
    </Tabs>
  );
}
