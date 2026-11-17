import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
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
import { useApp } from '@/features/app/AppProvider';
import { PermissionCard } from '@/features/notifications/PermissionCard';
import { radius, spacing } from '@/theme';
import { useTheme } from '@/theme/useTheme';

type Greeting = 'morning' | 'afternoon' | 'evening';
const greetingFor = (hour: number): Greeting =>
  hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening';

export function Dashboard() {
  const router = useRouter();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { t } = useTranslation('dashboard');
  const { products, today, settings, ready, services } = useApp();
  const summary = summarize(products, today, settings.warningDays, settings.lowStockThreshold);
  const hasAny = products.some((p) => p.status === 'active');
  const upcoming = summary.upcoming.slice(0, 8);
  const attention = summary.expired.length + summary.expiringSoon.length;

  if (!ready) return null;

  const openInventory = (status: 'all' | 'low') =>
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
            {summary.expired.length > 0 ? (
              <Pressable
                testID="expired-banner"
                onPress={() => router.push('/expired')}
                accessibilityRole="button"
                accessibilityLabel={t('expiredReviewA11y', { count: summary.expired.length })}
                style={({ pressed }) => [
                  styles.banner,
                  { backgroundColor: colors.dangerBg, opacity: pressed ? 0.85 : 1 },
                ]}
              >
                <Ionicons name="alert-circle" size={22} color={colors.danger} />
                <View style={styles.flex}>
                  <AppText variant="subheading" color={colors.danger}>
                    {t('expiredReview', { count: summary.expired.length })}
                  </AppText>
                  <AppText variant="caption" muted>
                    {t('expiredReviewHint')}
                  </AppText>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.danger} />
              </Pressable>
            ) : null}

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

            {summary.lowStock.length > 0 ? (
              <Pressable
                testID="low-stock-link"
                onPress={() => openInventory('low')}
                accessibilityRole="button"
                style={styles.lowRow}
              >
                <Ionicons name="cube-outline" size={18} color={colors.textMuted} />
                <AppText variant="caption" muted style={styles.flex}>
                  {t('lowStock', { count: summary.lowStock.length })}
                </AppText>
                <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
              </Pressable>
            ) : null}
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
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radius.lg,
  },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  list: { gap: spacing.sm },
  lowRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 44 },
});
