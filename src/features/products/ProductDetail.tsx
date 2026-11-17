import React, { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { Collapsible } from '@/components/Collapsible';
import { FadeIn } from '@/components/FadeIn';
import { showToast } from '@/components/Toast';
import { Screen } from '@/components/Screen';
import { ProductImage } from '@/components/ProductImage';
import { StatusBadge } from '@/components/StatusBadge';
import { AppText } from '@/components/Text';
import { getExpiryStatus } from '@/domain/status';
import { CATEGORIES, type Product, type Settings } from '@/domain/types';
import { useApp } from '@/features/app/AppProvider';
import { displayStorage, displayUnit } from '@/i18n/labels';
import { useFormat } from '@/i18n/useFormat';
import { haptics } from '@/services/haptics';
import { spacing } from '@/theme';
import { QuantityDialog } from './QuantityDialog';

const pad = (n: number) => String(n).padStart(2, '0');

function reminderSummary(t: TFunction, p: Product, s: Settings): string {
  if (p.status !== 'active') return t('products:detail.remindersInactive');
  if (!p.remindersEnabled) return t('products:detail.remindersOffProduct');
  const parts = [...p.reminderOffsets]
    .sort((a, b) => b - a)
    .map((n) =>
      n === 0 ? t('products:detail.offsetOnDay') : t('common:offsets.before', { count: n }),
    );
  const base =
    parts.length > 0
      ? t('products:detail.reminderAt', {
          offsets: parts.join(', '),
          time: `${pad(s.reminderHour)}:${pad(s.reminderMinute)}`,
        })
      : t('products:detail.noOffsets');
  return s.notificationsEnabled ? base : t('products:detail.paused', { summary: base });
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row} accessible accessibilityLabel={`${label}: ${value}`}>
      <AppText variant="caption" muted>
        {label}
      </AppText>
      <AppText>{value}</AppText>
    </View>
  );
}

export function ProductDetail() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const app = useApp();
  const { t, i18n } = useTranslation(['products', 'common']);
  const f = useFormat();
  const product = app.products.find((p) => p.id === id);
  const [quantityOpen, setQuantityOpen] = useState(false);

  if (!product) {
    return (
      <Screen>
        <Stack.Screen options={{ title: t('screen.product') }} />
        <AppText variant="heading">{t('notFound.title')}</AppText>
        <AppText muted>{t('notFound.message')}</AppText>
        <Button title={t('notFound.backHome')} onPress={() => router.replace('/')} />
      </Screen>
    );
  }

  const status = getExpiryStatus(product, app.today, app.settings.warningDays);
  const qty =
    product.quantity !== null
      ? `${f.number(product.quantity)}${product.unit ? ` ${displayUnit(i18n, product.unit)}` : ''}`
      : null;
  const brandCategory = [product.brand, t(`common:categories.${product.category}`)]
    .filter(Boolean)
    .join(' · ');
  const lifecycle = async (to: 'consumed' | 'discarded' | 'active') => {
    const r = await app.setLifecycle(product.id, to);
    if (!r.ok) {
      Alert.alert(t('detail.couldNotUpdate'), f.msg(r.error));
      return;
    }
    if (to === 'discarded') haptics.warning();
    else haptics.success();
    showToast(
      to === 'consumed'
        ? t('detail.toastConsumed')
        : to === 'discarded'
          ? t('detail.toastDiscarded')
          : t('detail.toastRestored'),
    );
  };

  const confirmDelete = () =>
    Alert.alert(t('detail.deleteTitle', { name: product.name }), t('detail.deleteMessage'), [
      { text: t('common:actions.cancel'), style: 'cancel' },
      {
        text: t('common:actions.delete'),
        style: 'destructive',
        onPress: async () => {
          await app.deleteProduct(product.id);
          haptics.warning();
          router.back();
        },
      },
    ]);

  return (
    <Screen>
      <Stack.Screen options={{ title: '' }} />
      <FadeIn>
        <Card style={styles.header}>
          <View style={styles.hero}>
            <ProductImage
              testID="detail-image"
              uri={product.imageUrl}
              size={72}
              icon={
                (CATEGORIES.find((c) => c.key === product.category)?.icon ??
                  'cube-outline') as keyof typeof Ionicons.glyphMap
              }
              label={t('detail.imageAlt', { name: product.name })}
              placeholderLabel={t('detail.imageNone')}
              errorLabel={t('detail.imageFailed')}
            />
            <View style={styles.heroText}>
              <AppText variant="title" accessibilityRole="header">
                {product.name}
              </AppText>
              <AppText muted>{brandCategory}</AppText>
            </View>
          </View>
          <StatusBadge status={status} />
          {status.kind === 'expired' || status.kind === 'today' ? (
            <AppText variant="caption" muted>
              {t('detail.caution')}
            </AppText>
          ) : null}
          <View style={styles.facts}>
            <View style={styles.flex}>
              <Row label={t('detail.expiryDate')} value={f.date(product.expiryDate)} />
            </View>
            {qty ? (
              <View style={styles.flex}>
                <Row label={t('detail.quantity')} value={qty} />
              </View>
            ) : null}
          </View>
        </Card>
      </FadeIn>

      <View style={styles.actions}>
        {product.status === 'active' ? (
          <>
            <Button
              title={t('detail.markConsumed')}
              icon="checkmark-done"
              onPress={() => void lifecycle('consumed')}
            />
            <View style={styles.pair}>
              <Button
                title={t('detail.edit')}
                icon="create-outline"
                variant="secondary"
                style={styles.flex}
                onPress={() =>
                  router.push({ pathname: '/product/form', params: { id: product.id } })
                }
              />
              {product.quantity !== null ? (
                <Button
                  title={t('detail.adjustQuantity')}
                  icon="remove-circle-outline"
                  variant="secondary"
                  style={styles.flex}
                  onPress={() => setQuantityOpen(true)}
                />
              ) : null}
            </View>
            <Button
              title={t('detail.markDiscarded')}
              icon="trash-bin-outline"
              variant="ghost"
              onPress={() => void lifecycle('discarded')}
            />
          </>
        ) : (
          <Button
            title={t('detail.restore')}
            icon="arrow-undo"
            onPress={() => void lifecycle('active')}
          />
        )}
      </View>

      <Collapsible title={t('detail.more')} testID="more-details">
        <Card style={styles.details}>
          {product.purchaseDate ? (
            <Row label={t('detail.purchased')} value={f.date(product.purchaseDate)} />
          ) : null}
          {product.manufacturingDate ? (
            <Row label={t('detail.manufactured')} value={f.date(product.manufacturingDate)} />
          ) : null}
          {product.batchNumber ? (
            <Row label={t('detail.batch')} value={product.batchNumber} />
          ) : null}
          {product.storageLocation ? (
            <Row
              label={t('detail.storedIn')}
              value={displayStorage(i18n, product.storageLocation)}
            />
          ) : null}
          <Row label={t('detail.reminders')} value={reminderSummary(t, product, app.settings)} />
          {product.barcode ? <Row label={t('detail.barcode')} value={product.barcode} /> : null}
          {product.notes ? <Row label={t('detail.notes')} value={product.notes} /> : null}
          {product.statusChangedAt ? (
            <Row
              label={
                product.status === 'consumed' ? t('detail.consumedOn') : t('detail.discardedOn')
              }
              value={f.date(product.statusChangedAt.slice(0, 10))}
            />
          ) : null}
        </Card>
      </Collapsible>

      <View style={styles.footer}>
        <Button
          title={t('detail.addBatch')}
          icon="copy-outline"
          variant="ghost"
          onPress={() =>
            router.push({ pathname: '/product/form', params: { copyFrom: product.id } })
          }
        />
        <Button
          title={t('detail.delete')}
          icon="trash-outline"
          variant="danger"
          onPress={confirmDelete}
        />
      </View>

      {product.quantity !== null ? (
        <QuantityDialog
          product={product}
          visible={quantityOpen}
          onClose={() => setQuantityOpen(false)}
        />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  header: { gap: spacing.md },
  hero: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  heroText: { flex: 1, gap: spacing.xs },
  facts: { flexDirection: 'row', gap: spacing.lg },
  details: { gap: spacing.md },
  row: { gap: 2 },
  actions: { gap: spacing.sm },
  pair: { flexDirection: 'row', gap: spacing.sm },
  footer: { gap: spacing.xs, alignItems: 'stretch' },
});
