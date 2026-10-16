import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { getExpiryStatus } from '@/domain/status';
import { CATEGORIES, type Product } from '@/domain/types';
import { useApp } from '@/features/app/AppProvider';
import { displayUnit } from '@/i18n/labels';
import { useFormat } from '@/i18n/useFormat';
import { radius, spacing } from '@/theme';
import { useTheme } from '@/theme/useTheme';
import { StatusBadge } from './StatusBadge';
import { AppText } from './Text';

export function ProductCard({ product }: { product: Product }) {
  const { colors } = useTheme();
  const router = useRouter();
  const { t, i18n } = useTranslation('products');
  const f = useFormat();
  const { today, settings } = useApp();
  const status = getExpiryStatus(product, today, settings.warningDays);
  const statusText = f.msg(status.label);
  const dateText = f.date(product.expiryDate);
  const icon = (CATEGORIES.find((c) => c.key === product.category)?.icon ??
    'cube-outline') as keyof typeof Ionicons.glyphMap;
  const qty =
    product.quantity !== null
      ? `${f.number(product.quantity)}${product.unit ? ` ${displayUnit(i18n, product.unit)}` : ''}`
      : null;
  const accent = {
    danger: colors.danger,
    warning: colors.warning,
    ok: colors.primary,
    neutral: colors.border,
  }[status.severity];

  return (
    <Pressable
      testID={`product-${product.id}`}
      accessibilityRole="button"
      accessibilityLabel={
        qty
          ? t('card.a11yQty', { name: product.name, status: statusText, date: dateText, qty })
          : t('card.a11y', { name: product.name, status: statusText, date: dateText })
      }
      onPress={() => router.push({ pathname: '/product/[id]', params: { id: product.id } })}
      style={({ pressed }) => [
        styles.card,
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
          borderLeftColor: accent,
          opacity: pressed ? 0.85 : 1,
        },
      ]}
    >
      <View style={[styles.icon, { backgroundColor: colors.surfaceAlt }]}>
        <Ionicons name={icon} size={22} color={colors.textMuted} />
      </View>
      <View style={styles.body}>
        <AppText variant="subheading" numberOfLines={1}>
          {product.name}
        </AppText>
        <AppText variant="caption" muted numberOfLines={1}>
          {[
            product.brand,
            t(`common:categories.${product.category}`, {
              defaultValue: t('common:categories.other'),
            }),
            qty,
          ]
            .filter(Boolean)
            .join(' · ')}
        </AppText>
        <AppText variant="caption" muted>
          {t('card.expires', { date: dateText })}
        </AppText>
        <StatusBadge status={status} />
      </View>
      <Ionicons name="chevron-forward" size={20} color={colors.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderLeftWidth: 5,
  },
  icon: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: { flex: 1, gap: spacing.xs },
});
