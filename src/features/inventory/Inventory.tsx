import React, { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/Button';
import { Chip } from '@/components/Chip';
import { EmptyState } from '@/components/EmptyState';
import { AddProductFab } from '@/components/Fab';
import { ProductCard } from '@/components/ProductCard';
import { Sheet } from '@/components/Sheet';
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

/** Number of filters that differ from the default, shown as a dot count on the filter button. */
function activeFilterCount(q: InventoryQuery): number {
  return (
    (q.lifecycle !== DEFAULT_QUERY.lifecycle ? 1 : 0) +
    (q.category !== DEFAULT_QUERY.category ? 1 : 0) +
    (q.status !== DEFAULT_QUERY.status ? 1 : 0) +
    (q.sort !== DEFAULT_QUERY.sort ? 1 : 0)
  );
}

const STATUS_PRESETS = ['all', 'soon', 'low', 'expired', 'today', 'safe'] as const;
type StatusPreset = (typeof STATUS_PRESETS)[number];
const isStatusPreset = (s: string | undefined): s is StatusPreset =>
  STATUS_PRESETS.includes(s as StatusPreset);
const presetQuery = (s: string | undefined): InventoryQuery =>
  isStatusPreset(s) ? { ...DEFAULT_QUERY, status: s } : DEFAULT_QUERY;

export function Inventory() {
  const { colors } = useTheme();
  const { t } = useTranslation(['inventory', 'common']);
  const { products, today, settings } = useApp();
  const params = useLocalSearchParams<{ status?: string; k?: string }>();
  // The tab is created the first time it is opened, with Home's filter already in its params.
  const [query, setQuery] = useState<InventoryQuery>(() => presetQuery(params.status));
  const [sheetOpen, setSheetOpen] = useState(false);

  // A later tap on a Home tile (the tab is already open) changes the key, so the filter is applied again.
  const presetKey = `${params.status ?? ''}|${params.k ?? ''}`;
  const [appliedKey, setAppliedKey] = useState(presetKey);
  if (presetKey !== appliedKey) {
    setAppliedKey(presetKey);
    if (isStatusPreset(params.status)) setQuery(presetQuery(params.status));
  }

  const results = useMemo(
    () => filterInventory(products, query, today, settings.warningDays, settings.lowStockThreshold),
    [products, query, today, settings.warningDays, settings.lowStockThreshold],
  );
  const patch = (p: Partial<InventoryQuery>) => setQuery((q) => ({ ...q, ...p }));
  const isActiveView = query.lifecycle === 'active';
  const filtering = query.text !== '' || query.category !== 'all' || query.status !== 'all';
  const filterCount = activeFilterCount(query);

  const header = (
    <View style={styles.header}>
      <View style={styles.searchRow}>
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
        <Pressable
          testID="filter-button"
          onPress={() => setSheetOpen(true)}
          accessibilityRole="button"
          accessibilityLabel={
            filterCount > 0
              ? t('inventory:filtersActive', { count: filterCount })
              : t('inventory:filters')
          }
          style={({ pressed }) => [
            styles.filterBtn,
            {
              backgroundColor: filterCount > 0 ? colors.primarySoft : colors.surface,
              borderColor: filterCount > 0 ? colors.primary : colors.border,
              opacity: pressed ? 0.8 : 1,
            },
          ]}
        >
          <Ionicons
            name="options-outline"
            size={22}
            color={filterCount > 0 ? colors.primary : colors.text}
          />
          {filterCount > 0 ? (
            <View style={[styles.dot, { backgroundColor: colors.primary }]}>
              <AppText variant="caption" color={colors.onPrimary} style={styles.dotText}>
                {filterCount}
              </AppText>
            </View>
          ) : null}
        </Pressable>
      </View>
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
        ItemSeparatorComponent={() => <View style={{ height: spacing.sm }} />}
        keyboardShouldPersistTaps="handled"
        initialNumToRender={10}
        windowSize={7}
      />
      <AddProductFab />

      <Sheet
        visible={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title={t('inventory:filters')}
        closeLabel={t('common:actions.close')}
      >
        <Group label={t('inventory:show')}>
          {VIEW_OPTIONS.map((o) => (
            <Chip
              key={o}
              label={t(`inventory:view.${o}`)}
              selected={query.lifecycle === o}
              onPress={() => patch({ lifecycle: o })}
            />
          ))}
        </Group>
        <Group label={t('inventory:category')}>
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
        </Group>
        {isActiveView ? (
          <Group label={t('inventory:status')}>
            {STATUS_OPTIONS.map((o) => (
              <Chip
                key={o}
                label={t(`inventory:statusFilter.${o}`)}
                selected={query.status === o}
                onPress={() => patch({ status: o })}
              />
            ))}
          </Group>
        ) : null}
        <Group label={t('inventory:sortBy')}>
          {SORT_OPTIONS.map((o) => (
            <Chip
              key={o}
              label={t(`inventory:sort.${o}`)}
              selected={query.sort === o}
              onPress={() => patch({ sort: o })}
            />
          ))}
        </Group>
        <View style={styles.sheetActions}>
          <Button
            title={t('inventory:reset')}
            variant="ghost"
            disabled={filterCount === 0}
            onPress={() => setQuery((q) => ({ ...DEFAULT_QUERY, text: q.text }))}
            style={styles.flex}
          />
          <Button
            title={t('inventory:done', { count: results.length })}
            onPress={() => setSheetOpen(false)}
            style={styles.flex}
          />
        </View>
      </Sheet>
    </View>
  );
}

function Group({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={styles.group}>
      <AppText variant="label" muted>
        {label}
      </AppText>
      <View style={styles.chips}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { padding: spacing.lg, paddingBottom: 100 },
  header: { gap: spacing.sm, marginBottom: spacing.md },
  searchRow: { flexDirection: 'row', gap: spacing.sm },
  search: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: MIN_TOUCH,
    borderWidth: 1,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.md,
  },
  searchInput: { flex: 1, fontSize: 16, minHeight: MIN_TOUCH },
  filterBtn: {
    width: MIN_TOUCH,
    height: MIN_TOUCH,
    borderRadius: radius.lg,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: {
    position: 'absolute',
    top: -6,
    right: -6,
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  dotText: { fontSize: 12, lineHeight: 16, fontWeight: '700' },
  group: { gap: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  sheetActions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm },
});
