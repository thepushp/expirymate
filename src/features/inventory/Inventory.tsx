import React, { useMemo, useState } from 'react';
import { FlatList, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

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

const STATUS_OPTIONS: { key: StatusFilter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'expired', label: 'Expired' },
  { key: 'today', label: 'Expires today' },
  { key: 'soon', label: 'Expiring soon' },
  { key: 'safe', label: 'Safe for now' },
  { key: 'low', label: 'Low stock' },
];
const SORT_OPTIONS: { key: SortKey; label: string }[] = [
  { key: 'expiry', label: 'Nearest expiry' },
  { key: 'name', label: 'Name' },
  { key: 'added', label: 'Recently added' },
];
const VIEW_OPTIONS: { key: InventoryQuery['lifecycle']; label: string }[] = [
  { key: 'active', label: 'In stock' },
  { key: 'consumed', label: 'Consumed' },
  { key: 'discarded', label: 'Discarded' },
];

export function Inventory() {
  const { colors } = useTheme();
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
          accessibilityLabel="Search by product name or brand"
          placeholder="Search name or brand"
          placeholderTextColor={colors.textMuted}
          value={query.text}
          onChangeText={(text) => patch({ text })}
          style={[styles.searchInput, { color: colors.text }]}
          returnKeyType="search"
          autoCorrect={false}
        />
      </View>

      <ChipRow label="Show">
        {VIEW_OPTIONS.map((o) => (
          <Chip
            key={o.key}
            label={o.label}
            selected={query.lifecycle === o.key}
            onPress={() => patch({ lifecycle: o.key })}
          />
        ))}
      </ChipRow>
      <ChipRow label="Category">
        <Chip
          label="All"
          selected={query.category === 'all'}
          onPress={() => patch({ category: 'all' })}
          accessibilityLabel="All categories"
        />
        {CATEGORIES.map((c) => (
          <Chip
            key={c.key}
            label={c.label}
            selected={query.category === c.key}
            onPress={() => patch({ category: c.key })}
          />
        ))}
      </ChipRow>
      {isActiveView ? (
        <ChipRow label="Status">
          {STATUS_OPTIONS.map((o) => (
            <Chip
              key={o.key}
              label={o.label}
              selected={query.status === o.key}
              onPress={() => patch({ status: o.key })}
            />
          ))}
        </ChipRow>
      ) : null}
      <ChipRow label="Sort by">
        {SORT_OPTIONS.map((o) => (
          <Chip
            key={o.key}
            label={o.label}
            selected={query.sort === o.key}
            onPress={() => patch({ sort: o.key })}
          />
        ))}
      </ChipRow>
      <AppText variant="caption" muted accessibilityLiveRegion="polite">
        {results.length} {results.length === 1 ? 'product' : 'products'}
      </AppText>
    </View>
  );

  const empty = filtering ? (
    <EmptyState
      icon="search-outline"
      title="No matches"
      message="Try a different search or clear the filters."
    />
  ) : isActiveView ? (
    <EmptyState
      icon="basket-outline"
      title="Your inventory is empty"
      message="Products you add will appear here, ordered by expiry date."
    />
  ) : (
    <EmptyState
      icon="time-outline"
      title={`Nothing ${query.lifecycle} yet`}
      message="Products you mark as consumed or discarded are kept here as a history."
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
