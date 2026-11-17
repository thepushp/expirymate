import React from 'react';
import { ActivityIndicator, Image, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { AppText } from '@/components/Text';
import type { LookupFailure, ProductMetadata } from '@/services/lookup/types';
import { radius, spacing } from '@/theme';
import { useTheme } from '@/theme/useTheme';

/** Progress of the product lookup for the barcode currently held by the scanner. */
export type BarcodeLookup =
  | { status: 'looking'; code: string }
  | {
      status: 'found';
      code: string;
      product: ProductMetadata;
      source: 'cache' | 'network';
      stale: boolean;
    }
  | { status: 'notFound'; code: string }
  | { status: 'error'; code: string; reason: LookupFailure };

interface Props {
  lookup: BarcodeLookup;
  onRetry: () => void;
  onRefresh: () => void;
  onRemove: () => void;
  /** Reminds the user that a barcode never carries the expiry date (shown before the date photo). */
  showExpiryNote?: boolean;
}

export function BarcodeCard({ lookup, onRetry, onRefresh, onRemove, showExpiryNote }: Props) {
  const { colors } = useTheme();
  const { t } = useTranslation('scan');
  const { t: tc } = useTranslation('common');

  const header = (
    <View style={styles.row}>
      <Ionicons name="barcode-outline" size={22} color={colors.textMuted} />
      <AppText variant="caption" muted style={styles.flex}>
        {lookup.code}
      </AppText>
      <Button
        testID="scan-remove"
        title={t('details.removeBarcode')}
        variant="ghost"
        onPress={onRemove}
      />
    </View>
  );

  if (lookup.status === 'looking') {
    return (
      <Card style={styles.gap} accessibilityLiveRegion="polite" testID="scan-looking">
        {header}
        <View style={styles.row}>
          <ActivityIndicator color={colors.primary} />
          <AppText muted>{t('looking')}</AppText>
        </View>
      </Card>
    );
  }

  if (lookup.status === 'found') {
    const { product } = lookup;
    return (
      <Card style={styles.gap} testID="scan-found">
        {header}
        <View style={styles.row}>
          {product.imageUrl ? (
            <Image
              source={{ uri: product.imageUrl }}
              style={[styles.image, { backgroundColor: colors.surfaceAlt }]}
              accessibilityIgnoresInvertColors
            />
          ) : null}
          <View style={styles.flex}>
            <AppText variant="subheading">{product.name ?? t('found.unnamed')}</AppText>
            {product.brand ? <AppText muted>{product.brand}</AppText> : null}
            {product.packageSize ? (
              <AppText variant="caption" muted>
                {t('found.packageSize', { size: product.packageSize })}
              </AppText>
            ) : null}
          </View>
        </View>
        {lookup.stale ? (
          <AppText variant="caption" color={colors.warning}>
            {t('found.stale')}
          </AppText>
        ) : lookup.source === 'cache' ? (
          <AppText variant="caption" muted>
            {t('found.fromCache')}
          </AppText>
        ) : null}
        {showExpiryNote ? (
          <AppText variant="caption" muted>
            {t('found.reminder')}
          </AppText>
        ) : null}
        <Button
          testID="scan-refresh"
          title={t('found.refresh')}
          variant="ghost"
          onPress={onRefresh}
        />
      </Card>
    );
  }

  if (lookup.status === 'notFound') {
    return (
      <Card style={styles.gap} testID="scan-not-found">
        {header}
        <AppText variant="subheading" accessibilityRole="header">
          {t('notFound.title')}
        </AppText>
        <AppText muted>{t('notFound.message')}</AppText>
      </Card>
    );
  }

  return (
    <Card style={styles.gap} testID="scan-error">
      {header}
      <AppText variant="subheading" accessibilityRole="header">
        {t('error.title')}
      </AppText>
      <AppText>{t(`error.${lookup.reason}`)}</AppText>
      <AppText muted>{t('error.keptNote')}</AppText>
      <Button testID="scan-retry" title={tc('actions.retry')} onPress={onRetry} />
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  gap: { gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  image: { width: 64, height: 64, borderRadius: radius.md },
});
