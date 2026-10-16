import React from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/Button';
import { EmptyState } from '@/components/EmptyState';
import { AddProductFab } from '@/components/Fab';
import { ProductCard } from '@/components/ProductCard';
import { AppText } from '@/components/Text';
import { summarize } from '@/domain/status';
import type { Product } from '@/domain/types';
import { useApp } from '@/features/app/AppProvider';
import { spacing } from '@/theme';
import { useTheme } from '@/theme/useTheme';

export function ExpiredList() {
  const { colors } = useTheme();
  const { t } = useTranslation('inventory');
  const { products, today, settings, setLifecycle } = useApp();
  const expired = summarize(
    products,
    today,
    settings.warningDays,
    settings.lowStockThreshold,
  ).expired;

  const renderItem = ({ item }: { item: Product }) => (
    <View style={styles.item}>
      <ProductCard product={item} />
      <View style={styles.actions}>
        <Button
          title={t('expired.discarded')}
          icon="trash-bin-outline"
          variant="secondary"
          style={styles.flex}
          accessibilityLabel={t('expired.markDiscarded', { name: item.name })}
          onPress={() => void setLifecycle(item.id, 'discarded')}
        />
        <Button
          title={t('expired.usedIt')}
          icon="checkmark"
          variant="secondary"
          style={styles.flex}
          accessibilityLabel={t('expired.markConsumed', { name: item.name })}
          onPress={() => void setLifecycle(item.id, 'consumed')}
        />
      </View>
    </View>
  );

  return (
    <View style={[styles.flex, { backgroundColor: colors.background }]}>
      <FlatList
        data={expired}
        keyExtractor={(p) => p.id}
        renderItem={renderItem}
        contentContainerStyle={styles.content}
        ListHeaderComponent={
          expired.length > 0 ? (
            <AppText muted style={styles.intro}>
              {t('expired.intro')}
            </AppText>
          ) : undefined
        }
        ListEmptyComponent={
          <EmptyState
            icon="shield-checkmark-outline"
            title={t('expired.emptyTitle')}
            message={t('expired.emptyMessage')}
          />
        }
      />
      <AddProductFab />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { padding: spacing.lg, paddingBottom: 100, gap: spacing.lg },
  intro: { marginBottom: spacing.sm },
  item: { gap: spacing.sm },
  actions: { flexDirection: 'row', gap: spacing.sm },
});
