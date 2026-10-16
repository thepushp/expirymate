import React, { useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/Button';
import { AppText } from '@/components/Text';
import { TextField } from '@/components/TextField';
import { parseNumber } from '@/domain/validation';
import type { Product } from '@/domain/types';
import { useApp, type ActionResult } from '@/features/app/AppProvider';
import { displayUnit } from '@/i18n/labels';
import { useFormat } from '@/i18n/useFormat';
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
  const { t, i18n } = useTranslation(['products', 'common']);
  const f = useFormat();
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const amountText = `${f.number(product.quantity ?? 0)}${product.unit ? ` ${displayUnit(i18n, product.unit)}` : ''}`;

  const run = async (action: (n: number) => Promise<ActionResult>) => {
    const n = parseNumber(value);
    if (n === null) {
      setError(t('common:validation.quantityNumber'));
      return;
    }
    setBusy(true);
    try {
      const r = await action(n);
      if (!r.ok) setError(f.msg(r.error));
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
        accessibilityLabel={t('common:actions.close')}
      />
      <View style={styles.center} pointerEvents="box-none">
        <View style={[styles.sheet, { backgroundColor: colors.surface }]} accessibilityViewIsModal>
          <AppText variant="heading">{t('quantity.title')}</AppText>
          <AppText muted>{t('quantity.current', { amount: amountText })}</AppText>
          <TextField
            label={t('quantity.amount')}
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
            title={t('quantity.use')}
            onPress={() => void run((n) => app.consumeAmount(product.id, n))}
            loading={busy}
          />
          <Button
            title={t('quantity.set')}
            variant="secondary"
            onPress={() => void run((n) => app.setQuantity(product.id, n))}
            disabled={busy}
          />
          <Button title={t('quantity.cancel')} variant="ghost" onPress={onClose} />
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
