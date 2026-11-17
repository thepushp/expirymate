import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { AddProductFab } from '@/components/Fab';
import { EmptyState } from '@/components/EmptyState';
import { FadeIn } from '@/components/FadeIn';
import { ProductCard } from '@/components/ProductCard';
import { Screen } from '@/components/Screen';
import { AppText } from '@/components/Text';
import { summarize } from '@/domain/status';
import { useDoubleBackToExit } from '@/features/app/useDoubleBackToExit';
import { useApp } from '@/features/app/AppProvider';
import { PermissionCard } from '@/features/notifications/PermissionCard';
import { radius, spacing } from '@/theme';
import { useTheme } from '@/theme/useTheme';

type Greeting = 'morning' | 'afternoon' | 'evening';
const greetingFor = (hour: number): Greeting =>
  hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening';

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
    neutral: [colors.text, colors.surfaceAlt],
  }[tone];
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={t('tiles.a11y', { label, value })}
      style={({ pressed }) => [
        styles.tile,
        { backgroundColor: map[1], opacity: pressed ? 0.85 : 1 },
      ]}
    >
      <AppText variant="display" color={map[0]}>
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
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { t } = useTranslation('dashboard');
  const { t: tc } = useTranslation('common');
  useDoubleBackToExit(tc('exit.pressBackAgain'));
  const { products, today, settings, ready, services } = useApp();
  const summary = summarize(products, today, settings.warningDays, settings.lowStockThreshold);
  const hasAny = products.some((p) => p.status === 'active');
  const upcoming = summary.upcoming.slice(0, 8);
  const attention = summary.expired.length + summary.expiringSoon.length;

  if (!ready) return null;

  const openInventory = (status: 'all' | 'soon' | 'low') =>
    router.push({ pathname: '/inventory', params: { status, k: String(Date.now()) } });

  return (
    <View style={styles.flex}>
      <Screen bottomPadding={90}>
        <View style={{ height: insets.top }} />
        <View style={styles.header}>
          <AppText variant="display" accessibilityRole="header">
            {t(`greeting.${greetingFor(services.now().getHours())}`)}
          </AppText>
          {hasAny ? (
            <AppText muted>
              {attention > 0 ? t('summary.attention', { count: attention }) : t('summary.allGood')}
            </AppText>
          ) : null}
        </View>

        <PermissionCard />

        {!hasAny ? (
          <EmptyState
            icon="leaf-outline"
            title={t('empty.title')}
            message={t('empty.message')}
            actionLabel={t('empty.action')}
            onAction={() => router.push('/product/form')}
          />
        ) : (
          <>
            <View style={styles.tiles}>
              <Tile
                testID="tile-active"
                label={t('tiles.active')}
                value={summary.activeCount}
                tone="neutral"
                onPress={() => openInventory('all')}
              />
              <Tile
                testID="tile-soon"
                label={t('tiles.soon', { count: settings.warningDays })}
                value={summary.expiringSoon.length}
                tone="warning"
                onPress={() => openInventory('soon')}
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
                onPress={() => openInventory('low')}
              />
            </View>

            <View style={styles.sectionHead}>
              <AppText variant="heading" accessibilityRole="header">
                {t('comingUp')}
              </AppText>
              <Pressable
                onPress={() => openInventory('all')}
                accessibilityRole="button"
                accessibilityLabel={t('seeAllA11y')}
                hitSlop={8}
              >
                <AppText variant="label" color={colors.primary}>
                  {t('seeAll')}
                </AppText>
              </Pressable>
            </View>
            {upcoming.length === 0 ? (
              <AppText muted>{t('noUpcoming')}</AppText>
            ) : (
              <View style={styles.list}>
                {upcoming.map((p, i) => (
                  <FadeIn key={p.id} index={i}>
                    <ProductCard product={p} />
                  </FadeIn>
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
  header: { gap: spacing.xs, marginTop: spacing.sm },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  tile: {
    flexGrow: 1,
    flexBasis: '45%',
    borderRadius: radius.lg,
    padding: spacing.lg,
    gap: spacing.xs,
    minHeight: 92,
  },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  list: { gap: spacing.sm },
});
