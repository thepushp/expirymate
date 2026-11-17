import React from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { haptics } from '@/services/haptics';
import { useTheme } from '@/theme/useTheme';

export function AddProductFab() {
  const { colors } = useTheme();
  const router = useRouter();
  const { t } = useTranslation('products');
  return (
    <Pressable
      testID="add-product-fab"
      accessibilityRole="button"
      accessibilityLabel={t('screen.add')}
      onPress={() => {
        haptics.tap();
        router.push('/product/form');
      }}
      style={({ pressed }) => [
        styles.fab,
        {
          backgroundColor: colors.primary,
          shadowColor: colors.shadow,
          opacity: pressed ? 0.9 : 1,
          transform: [{ scale: pressed ? 0.95 : 1 }],
        },
      ]}
    >
      <Ionicons name="add" size={28} color={colors.onPrimary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fab: {
    position: 'absolute',
    right: 20,
    bottom: 20,
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 4,
    shadowOpacity: 0.16,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
  },
});
