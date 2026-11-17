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
import { ProductImage } from './ProductImage';
import { AppText } from './Text';

const THUMB_SIZE = 44;

/**
 * One compact row: what it is, how long is left, and when it expires. Urgent states are coloured text with an
 * icon; safe products stay muted so the eye lands on what needs attention.
 */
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
  const tone = {
    danger: colors.danger,
    warning: colors.warning,
    ok: colors.textMuted,
    neutral: colors.textMuted,
  }[status.severity];
  const urgent = status.severity === 'danger' || status.severity === 'warning';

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
          opacity: pressed ? 0.85 : 1,
          transform: [{ scale: pressed ? 0.985 : 1 }],
        },
      ]}
    >
      <ProductImage
        uri={product.imageUrl}
        size={THUMB_SIZE}
        icon={icon}
        testID={`thumb-${product.id}`}
      />
      <View style={styles.body}>
        <AppText variant="subheading" numberOfLines={1}>
          {product.name}
        </AppText>
        <View style={styles.statusRow}>
          {urgent ? (
            <Ionicons
              name={status.severity === 'danger' ? 'alert-circle' : 'time'}
              size={14}
              color={tone}
            />
          ) : null}
          <AppText variant="caption" color={tone} style={urgent ? styles.strong : undefined}>
            {statusText}
          </AppText>
        </View>
      </View>
      <View style={styles.side}>
        <AppText variant="caption" muted>
          {dateText}
        </AppText>
        {qty ? (
          <AppText variant="caption" muted numberOfLines={1}>
            {qty}
          </AppText>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  body: { flex: 1, gap: 2 },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  strong: { fontWeight: '600' },
  side: { alignItems: 'flex-end', gap: 2, maxWidth: 110 },
});
