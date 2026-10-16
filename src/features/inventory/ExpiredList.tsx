import React from 'react';
import { FlatList, StyleSheet, View } from 'react-native';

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
          title="Discarded"
          icon="trash-bin-outline"
          variant="secondary"
          style={styles.flex}
          accessibilityLabel={`Mark ${item.name} as discarded`}
          onPress={() => void setLifecycle(item.id, 'discarded')}
        />
        <Button
          title="Used it"
          icon="checkmark"
          variant="secondary"
          style={styles.flex}
          accessibilityLabel={`Mark ${item.name} as consumed`}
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
              These products are past their expiry date. Check each one carefully; when in doubt,
              throw it away. ExpiryMate cannot tell whether a product is still safe.
            </AppText>
          ) : undefined
        }
        ListEmptyComponent={
          <EmptyState
            icon="shield-checkmark-outline"
            title="Nothing has expired"
            message="Expired products will show up here so you can review and clear them."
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
