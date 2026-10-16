import React, { useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { AppText } from '@/components/Text';
import { TextField } from '@/components/TextField';
import { parseNumber } from '@/domain/validation';
import type { Product } from '@/domain/types';
import { useApp, type ActionResult } from '@/features/app/AppProvider';
import { radius, spacing } from '@/theme';
import { useTheme } from '@/theme/useTheme';

export function QuantityDialog({
  product,
  visible,
  onClose,
}: {
  product: Product;
  visible: boolean;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  const app = useApp();
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const unit = product.unit ? ` ${product.unit}` : '';

  const run = async (action: (n: number) => Promise<ActionResult>) => {
    const n = parseNumber(value);
    if (n === null) {
      setError('Enter a number, for example 1 or 0.5.');
      return;
    }
    setBusy(true);
    try {
      const r = await action(n);
      if (!r.ok) setError(r.error);
      else {
        setValue('');
        setError(undefined);
        onClose();
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable
        style={[styles.backdrop, { backgroundColor: colors.overlay }]}
        onPress={onClose}
        accessibilityLabel="Close"
      />
      <View style={styles.center} pointerEvents="box-none">
        <View style={[styles.sheet, { backgroundColor: colors.surface }]} accessibilityViewIsModal>
          <AppText variant="heading">Adjust quantity</AppText>
          <AppText muted>
            Currently {product.quantity}
            {unit}. Using all of it marks this batch as consumed.
          </AppText>
          <TextField
            label="Amount"
            value={value}
            onChangeText={(t) => {
              setValue(t);
              setError(undefined);
            }}
            keyboardType="decimal-pad"
            error={error}
            autoFocus
          />
          <Button
            title="Use this amount"
            onPress={() => void run((n) => app.consumeAmount(product.id, n))}
            loading={busy}
          />
          <Button
            title="Set quantity to this amount"
            variant="secondary"
            onPress={() => void run((n) => app.setQuantity(product.id, n))}
            disabled={busy}
          />
          <Button title="Cancel" variant="ghost" onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { ...StyleSheet.absoluteFill },
  center: { flex: 1, justifyContent: 'center', padding: spacing.lg },
  sheet: { borderRadius: radius.lg, padding: spacing.lg, gap: spacing.md },
});
