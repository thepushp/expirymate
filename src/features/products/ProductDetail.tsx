import React, { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';

import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { Screen } from '@/components/Screen';
import { StatusBadge } from '@/components/StatusBadge';
import { AppText } from '@/components/Text';
import { displayDate } from '@/domain/dates';
import { getExpiryStatus } from '@/domain/status';
import { categoryLabel, type Product, type Settings } from '@/domain/types';
import { useApp } from '@/features/app/AppProvider';
import { spacing } from '@/theme';
import { QuantityDialog } from './QuantityDialog';

function pad(n: number) {
  return String(n).padStart(2, '0');
}

function reminderSummary(p: Product, s: Settings): string {
  if (p.status !== 'active') return 'No reminders: this product is no longer in your inventory.';
  if (!p.remindersEnabled) return 'Reminders are off for this product.';
  const when = `at ${pad(s.reminderHour)}:${pad(s.reminderMinute)}`;
  const parts = [...p.reminderOffsets]
    .sort((a, b) => b - a)
    .map((n) => (n === 0 ? 'on the expiry day' : n === 1 ? '1 day before' : `${n} days before`));
  const base = parts.length ? `${parts.join(', ')} ${when}` : 'No reminder days selected';
  return s.notificationsEnabled ? base : `${base} (paused: reminders are off in Settings)`;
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
  const product = app.products.find((p) => p.id === id);
  const [quantityOpen, setQuantityOpen] = useState(false);

  if (!product) {
    return (
      <Screen>
        <Stack.Screen options={{ title: 'Product' }} />
        <AppText variant="heading">Product not found</AppText>
        <AppText muted>It may have been deleted.</AppText>
        <Button title="Back to home" onPress={() => router.replace('/')} />
      </Screen>
    );
  }

  const status = getExpiryStatus(product, app.today, app.settings.warningDays);
  const qty =
    product.quantity !== null
      ? `${product.quantity}${product.unit ? ` ${product.unit}` : ''}`
      : null;

  const lifecycle = async (to: 'consumed' | 'discarded' | 'active') => {
    const r = await app.setLifecycle(product.id, to);
    if (!r.ok) Alert.alert('Could not update', r.error);
  };

  const confirmDelete = () =>
    Alert.alert(
      `Delete ${product.name}?`,
      'This permanently removes the product and its reminders. If you just used it up or threw it away, mark it as consumed or discarded instead to keep a history.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            await app.deleteProduct(product.id);
            router.back();
          },
        },
      ],
    );

  return (
    <Screen>
      <Stack.Screen options={{ title: product.name }} />
      <Card style={styles.header}>
        <AppText variant="title" accessibilityRole="header">
          {product.name}
        </AppText>
        <AppText muted>
          {[product.brand, categoryLabel(product.category)].filter(Boolean).join(' · ')}
        </AppText>
        <StatusBadge status={status} />
        {status.kind === 'expired' || status.kind === 'today' ? (
          <AppText variant="caption" muted>
            Check this product carefully before any use. If you are unsure, it is safest to discard
            it.
          </AppText>
        ) : null}
      </Card>

      <Card style={styles.details}>
        <Row label="Expiry date" value={displayDate(product.expiryDate)} />
        {product.purchaseDate ? (
          <Row label="Purchased" value={displayDate(product.purchaseDate)} />
        ) : null}
        {qty ? <Row label="Quantity" value={qty} /> : null}
        {product.storageLocation ? <Row label="Stored in" value={product.storageLocation} /> : null}
        <Row label="Reminders" value={reminderSummary(product, app.settings)} />
        {product.notes ? <Row label="Notes" value={product.notes} /> : null}
        {product.statusChangedAt ? (
          <Row
            label={product.status === 'consumed' ? 'Consumed on' : 'Discarded on'}
            value={displayDate(product.statusChangedAt.slice(0, 10))}
          />
        ) : null}
      </Card>

      <View style={styles.actions}>
        {product.status === 'active' ? (
          <>
            <Button
              title="Mark as consumed"
              icon="checkmark-done"
              onPress={() => void lifecycle('consumed')}
            />
            <Button
              title="Mark as discarded"
              icon="trash-bin-outline"
              variant="secondary"
              onPress={() => void lifecycle('discarded')}
            />
            {product.quantity !== null ? (
              <Button
                title="Adjust quantity"
                icon="remove-circle-outline"
                variant="secondary"
                onPress={() => setQuantityOpen(true)}
              />
            ) : null}
            <Button
              title="Edit product"
              icon="create-outline"
              variant="secondary"
              onPress={() => router.push({ pathname: '/product/form', params: { id: product.id } })}
            />
          </>
        ) : (
          <Button
            title="Move back to inventory"
            icon="arrow-undo"
            onPress={() => void lifecycle('active')}
          />
        )}
        <Button
          title="Add another batch"
          icon="copy-outline"
          variant="secondary"
          onPress={() =>
            router.push({ pathname: '/product/form', params: { copyFrom: product.id } })
          }
        />
        <Button
          title="Delete product"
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
  details: { gap: spacing.md },
  row: { gap: 2 },
  actions: { gap: spacing.sm },
});
