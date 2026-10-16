import React, { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { Screen } from '@/components/Screen';
import { ProductImage } from '@/components/ProductImage';
import { StatusBadge } from '@/components/StatusBadge';
import { AppText } from '@/components/Text';
import { getExpiryStatus } from '@/domain/status';
import { CATEGORIES, type Product, type Settings } from '@/domain/types';
import { useApp } from '@/features/app/AppProvider';
import { displayStorage, displayUnit } from '@/i18n/labels';
import { useFormat } from '@/i18n/useFormat';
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
    if (!r.ok) Alert.alert(t('detail.couldNotUpdate'), f.msg(r.error));
  };

  const confirmDelete = () =>
    Alert.alert(t('detail.deleteTitle', { name: product.name }), t('detail.deleteMessage'), [
      { text: t('common:actions.cancel'), style: 'cancel' },
      {
        text: t('common:actions.delete'),
        style: 'destructive',
        onPress: async () => {
          await app.deleteProduct(product.id);
          router.back();
        },
      },
    ]);

  return (
    <Screen>
      <Stack.Screen options={{ title: product.name }} />
      <Card style={styles.header}>
        <View style={styles.hero}>
          <ProductImage
            testID="detail-image"
            uri={product.imageUrl}
            size={160}
            icon={
              (CATEGORIES.find((c) => c.key === product.category)?.icon ??
                'cube-outline') as keyof typeof Ionicons.glyphMap
            }
            label={t('detail.imageAlt', { name: product.name })}
            placeholderLabel={t('detail.imageNone')}
            errorLabel={t('detail.imageFailed')}
          />
        </View>
        <AppText variant="title" accessibilityRole="header">
          {product.name}
        </AppText>
        <AppText muted>{brandCategory}</AppText>
        <StatusBadge status={status} />
        {status.kind === 'expired' || status.kind === 'today' ? (
          <AppText variant="caption" muted>
            {t('detail.caution')}
          </AppText>
        ) : null}
      </Card>

      <Card style={styles.details}>
        <Row label={t('detail.expiryDate')} value={f.date(product.expiryDate)} />
        {product.purchaseDate ? (
          <Row label={t('detail.purchased')} value={f.date(product.purchaseDate)} />
        ) : null}
        {qty ? <Row label={t('detail.quantity')} value={qty} /> : null}
        {product.storageLocation ? (
          <Row label={t('detail.storedIn')} value={displayStorage(i18n, product.storageLocation)} />
        ) : null}
        <Row label={t('detail.reminders')} value={reminderSummary(t, product, app.settings)} />
        {product.barcode ? <Row label={t('detail.barcode')} value={product.barcode} /> : null}
        {product.notes ? <Row label={t('detail.notes')} value={product.notes} /> : null}
        {product.statusChangedAt ? (
          <Row
            label={product.status === 'consumed' ? t('detail.consumedOn') : t('detail.discardedOn')}
            value={f.date(product.statusChangedAt.slice(0, 10))}
          />
        ) : null}
      </Card>

      <View style={styles.actions}>
        {product.status === 'active' ? (
          <>
            <Button
              title={t('detail.markConsumed')}
              icon="checkmark-done"
              onPress={() => void lifecycle('consumed')}
            />
            <Button
              title={t('detail.markDiscarded')}
              icon="trash-bin-outline"
              variant="secondary"
              onPress={() => void lifecycle('discarded')}
            />
            {product.quantity !== null ? (
              <Button
                title={t('detail.adjustQuantity')}
                icon="remove-circle-outline"
                variant="secondary"
                onPress={() => setQuantityOpen(true)}
              />
            ) : null}
            <Button
              title={t('detail.edit')}
              icon="create-outline"
              variant="secondary"
              onPress={() => router.push({ pathname: '/product/form', params: { id: product.id } })}
            />
          </>
        ) : (
          <Button
            title={t('detail.restore')}
            icon="arrow-undo"
            onPress={() => void lifecycle('active')}
          />
        )}
        <Button
          title={t('detail.addBatch')}
          icon="copy-outline"
          variant="secondary"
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
  header: { gap: spacing.sm },
  hero: { alignItems: 'center' },
  details: { gap: spacing.md },
  row: { gap: 2 },
  actions: { gap: spacing.sm },
});
