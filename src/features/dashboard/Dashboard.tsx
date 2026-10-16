import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';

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
  const { t } = useTranslation('dashboard');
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
      accessibilityLabel={t('tiles.a11y', { label, value })}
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
  const { t } = useTranslation('dashboard');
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
              title={t('empty.title')}
              message={t('empty.message')}
              actionLabel={t('empty.action')}
              onAction={() => router.push('/product/form')}
            />
          </Card>
        ) : (
          <>
            <View style={styles.tiles}>
              <Tile
                testID="tile-active"
                label={t('tiles.active')}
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
                label={t('tiles.soon', { count: settings.warningDays })}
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
                label={t('tiles.expired')}
                value={summary.expired.length}
                tone="danger"
                onPress={() => router.push('/expired')}
              />
              <Tile
                testID="tile-low"
                label={t('tiles.low')}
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
                accessibilityLabel={t('expiredReviewA11y', { count: summary.expired.length })}
              >
                <Card style={styles.alertRow}>
                  <AppText variant="subheading">
                    {summary.expired.length} expired{' '}
                    {summary.expired.length === 1 ? 'product' : 'products'} to review
                  </AppText>
                  <AppText muted>{t('expiredReviewHint')}</AppText>
                </Card>
              </Pressable>
            ) : null}

            <AppText variant="heading" accessibilityRole="header">
              {t('comingUp')}
            </AppText>
            {upcoming.length === 0 ? (
              <AppText muted>{t('noUpcoming')}</AppText>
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
