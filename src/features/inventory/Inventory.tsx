import React, { useMemo, useState } from 'react';
import { FlatList, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import { Chip } from '@/components/Chip';
import { EmptyState } from '@/components/EmptyState';
import { AddProductFab } from '@/components/Fab';
import { ProductCard } from '@/components/ProductCard';
import { AppText } from '@/components/Text';
import {
  DEFAULT_QUERY,
  filterInventory,
  type InventoryQuery,
  type SortKey,
  type StatusFilter,
} from '@/domain/inventory';
import { CATEGORIES } from '@/domain/types';
import { useApp } from '@/features/app/AppProvider';
import { MIN_TOUCH, radius, spacing } from '@/theme';
import { useTheme } from '@/theme/useTheme';

const STATUS_OPTIONS: StatusFilter[] = ['all', 'expired', 'today', 'soon', 'safe', 'low'];
const SORT_OPTIONS: SortKey[] = ['expiry', 'name', 'added'];
const VIEW_OPTIONS: InventoryQuery['lifecycle'][] = ['active', 'consumed', 'discarded'];

export function Inventory() {
  const { colors } = useTheme();
  const { t } = useTranslation(['inventory', 'common']);
  const { products, today, settings } = useApp();
  const params = useLocalSearchParams<{ status?: string; k?: string }>();
  const [query, setQuery] = useState<InventoryQuery>(DEFAULT_QUERY);

  // Apply a status preset passed by the dashboard tiles. `k` changes on every tap so repeats re-apply.
  const presetKey = `${params.status ?? ''}|${params.k ?? ''}`;
  const [appliedKey, setAppliedKey] = useState(presetKey);
  if (presetKey !== appliedKey) {
    setAppliedKey(presetKey);
    const s = params.status;
    if (
      s === 'all' ||
      s === 'soon' ||
      s === 'low' ||
      s === 'expired' ||
      s === 'today' ||
      s === 'safe'
    ) {
      setQuery({ ...DEFAULT_QUERY, status: s });
    }
  }

  const results = useMemo(
    () => filterInventory(products, query, today, settings.warningDays, settings.lowStockThreshold),
    [products, query, today, settings.warningDays, settings.lowStockThreshold],
  );
  const patch = (p: Partial<InventoryQuery>) => setQuery((q) => ({ ...q, ...p }));
  const isActiveView = query.lifecycle === 'active';
  const filtering = query.text !== '' || query.category !== 'all' || query.status !== 'all';

  const header = (
    <View style={styles.header}>
      <View
        style={[styles.search, { backgroundColor: colors.surface, borderColor: colors.border }]}
      >
        <Ionicons name="search" size={20} color={colors.textMuted} />
        <TextInput
          testID="search-input"
          accessibilityLabel={t('inventory:searchLabel')}
          placeholder={t('inventory:searchPlaceholder')}
          placeholderTextColor={colors.textMuted}
          value={query.text}
          onChangeText={(text) => patch({ text })}
          style={[styles.searchInput, { color: colors.text }]}
          returnKeyType="search"
          autoCorrect={false}
        />
      </View>

      <ChipRow label={t('inventory:show')}>
        {VIEW_OPTIONS.map((o) => (
          <Chip
            key={o}
            label={t(`inventory:view.${o}`)}
            selected={query.lifecycle === o}
            onPress={() => patch({ lifecycle: o })}
          />
        ))}
      </ChipRow>
      <ChipRow label={t('inventory:category')}>
        <Chip
          label={t('inventory:all')}
          selected={query.category === 'all'}
          onPress={() => patch({ category: 'all' })}
          accessibilityLabel={t('inventory:allCategories')}
        />
        {CATEGORIES.map((c) => (
          <Chip
            key={c.key}
            label={t(`common:categories.${c.key}`)}
            selected={query.category === c.key}
            onPress={() => patch({ category: c.key })}
          />
        ))}
      </ChipRow>
      {isActiveView ? (
        <ChipRow label={t('inventory:status')}>
          {STATUS_OPTIONS.map((o) => (
            <Chip
              key={o}
              label={t(`inventory:statusFilter.${o}`)}
              selected={query.status === o}
              onPress={() => patch({ status: o })}
            />
          ))}
        </ChipRow>
      ) : null}
      <ChipRow label={t('inventory:sortBy')}>
        {SORT_OPTIONS.map((o) => (
          <Chip
            key={o}
            label={t(`inventory:sort.${o}`)}
            selected={query.sort === o}
            onPress={() => patch({ sort: o })}
          />
        ))}
      </ChipRow>
      <AppText variant="caption" muted accessibilityLiveRegion="polite">
        {t('inventory:count', { count: results.length })}
      </AppText>
    </View>
  );

  const empty = filtering ? (
    <EmptyState
      icon="search-outline"
      title={t('inventory:empty.noMatchesTitle')}
      message={t('inventory:empty.noMatchesMessage')}
    />
  ) : isActiveView ? (
    <EmptyState
      icon="basket-outline"
      title={t('inventory:empty.emptyTitle')}
      message={t('inventory:empty.emptyMessage')}
    />
  ) : (
    <EmptyState
      icon="time-outline"
      title={t(`inventory:empty.${query.lifecycle}Title`)}
      message={t('inventory:empty.historyMessage')}
    />
  );

  return (
    <View style={[styles.flex, { backgroundColor: colors.background }]}>
      <FlatList
        data={results}
        keyExtractor={(p) => p.id}
        renderItem={({ item }) => <ProductCard product={item} />}
        ListHeaderComponent={header}
        ListEmptyComponent={empty}
        contentContainerStyle={styles.content}
        ItemSeparatorComponent={() => <View style={{ height: spacing.md }} />}
        keyboardShouldPersistTaps="handled"
        initialNumToRender={10}
        windowSize={7}
      />
      <AddProductFab />
    </View>
  );
}

function ChipRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={styles.chipRow}>
      <AppText variant="label" muted>
        {label}
      </AppText>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chips}
        keyboardShouldPersistTaps="handled"
      >
        {children}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { padding: spacing.lg, paddingBottom: 100 },
  header: { gap: spacing.md, marginBottom: spacing.lg },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: MIN_TOUCH,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
  },
  searchInput: { flex: 1, fontSize: 16, minHeight: MIN_TOUCH },
  chipRow: { gap: spacing.xs },
  chips: { gap: spacing.sm, paddingRight: spacing.lg },
});
