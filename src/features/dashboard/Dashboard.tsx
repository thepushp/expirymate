import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';

import { AddProductFab } from '@/components/Fab';
import { Card } from '@/components/Card';
import { EmptyState } from '@/components/EmptyState';
import { ProductCard } from '@/components/ProductCard';
import { Screen } from '@/components/Screen';
import { AppText } from '@/components/Text';
import { summarize } from '@/domain/status';
import { useApp } from '@/features/app/AppProvider';
import { PermissionCard } from '@/features/notifications/PermissionCard';
import { radius, spacing } from '@/theme';
import { useTheme } from '@/theme/useTheme';

function Tile({
  label,
  value,
  tone,
  onPress,
  testID,
}: {
  label: string;
  value: number;
  tone: 'danger' | 'warning' | 'ok' | 'neutral';
  onPress: () => void;
  testID: string;
}) {
  const { colors } = useTheme();
  const map = {
    danger: [colors.danger, colors.dangerBg],
    warning: [colors.warning, colors.warningBg],
    ok: [colors.ok, colors.okBg],
    neutral: [colors.neutral, colors.neutralBg],
  }[tone];
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${value}`}
      style={[styles.tile, { backgroundColor: map[1] }]}
    >
      <AppText variant="title" color={map[0]}>
        {value}
      </AppText>
      <AppText variant="label" color={map[0]}>
        {label}
      </AppText>
    </Pressable>
  );
}

export function Dashboard() {
  const router = useRouter();
  const { products, today, settings, ready } = useApp();
  const summary = summarize(products, today, settings.warningDays, settings.lowStockThreshold);
  const hasAny = products.some((p) => p.status === 'active');
  const upcoming = summary.upcoming.slice(0, 8);

  if (!ready) return null;

  return (
    <View style={styles.flex}>
      <Screen bottomPadding={90}>
        <PermissionCard />
        {!hasAny ? (
          <Card>
            <EmptyState
              icon="basket-outline"
              title="Nothing to track yet"
              message="Add the products you have at home with their expiry dates. ExpiryMate will remind you before they expire so less goes to waste."
              actionLabel="Add your first product"
              onAction={() => router.push('/product/form')}
            />
          </Card>
        ) : (
          <>
            <View style={styles.tiles}>
              <Tile
                testID="tile-active"
                label="Active products"
                value={summary.activeCount}
                tone="neutral"
                onPress={() =>
                  router.push({
                    pathname: '/inventory',
                    params: { status: 'all', k: String(Date.now()) },
                  })
                }
              />
              <Tile
                testID="tile-soon"
                label={`Expiring in ${settings.warningDays} days`}
                value={summary.expiringSoon.length}
                tone="warning"
                onPress={() =>
                  router.push({
                    pathname: '/inventory',
                    params: { status: 'soon', k: String(Date.now()) },
                  })
                }
              />
              <Tile
                testID="tile-expired"
                label="Expired"
                value={summary.expired.length}
                tone="danger"
                onPress={() => router.push('/expired')}
              />
              <Tile
                testID="tile-low"
                label="Low stock"
                value={summary.lowStock.length}
                tone="ok"
                onPress={() =>
                  router.push({
                    pathname: '/inventory',
                    params: { status: 'low', k: String(Date.now()) },
                  })
                }
              />
            </View>

            {summary.expired.length > 0 ? (
              <Pressable
                onPress={() => router.push('/expired')}
                accessibilityRole="button"
                accessibilityLabel={`${summary.expired.length} expired products. Review them.`}
              >
                <Card style={styles.alertRow}>
                  <AppText variant="subheading">
                    {summary.expired.length} expired{' '}
                    {summary.expired.length === 1 ? 'product' : 'products'} to review
                  </AppText>
                  <AppText muted>Tap to check and discard or update them.</AppText>
                </Card>
              </Pressable>
            ) : null}

            <AppText variant="heading" accessibilityRole="header">
              Coming up
            </AppText>
            {upcoming.length === 0 ? (
              <AppText muted>No upcoming expiries.</AppText>
            ) : (
              <View style={styles.list}>
                {upcoming.map((p) => (
                  <ProductCard key={p.id} product={p} />
                ))}
              </View>
            )}
          </>
        )}
      </Screen>
      <AddProductFab />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  tile: {
    flexGrow: 1,
    flexBasis: '45%',
    borderRadius: radius.lg,
    padding: spacing.lg,
    gap: spacing.xs,
    minHeight: 88,
  },
  list: { gap: spacing.md },
  alertRow: { gap: spacing.xs },
});
