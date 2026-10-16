import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { MAX_REMINDER_DAYS, MAX_REMINDER_OFFSETS } from '@/domain/types';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { parseNumber } from '@/domain/validation';
import { spacing } from '@/theme';
import { Button } from './Button';
import { Chip } from './Chip';
import { AppText } from './Text';
import { TextField } from './TextField';

const PRESETS = [30, 14, 7, 3, 2, 1, 0];

export function offsetLabel(t: TFunction, n: number): string {
  return n === 0 ? t('common:offsets.onDay') : t('common:offsets.before', { count: n });
}

interface Props {
  value: number[];
  onChange: (next: number[]) => void;
  error?: string;
}

export function ReminderOffsetsPicker({ value, onChange, error }: Props) {
  const { t } = useTranslation('common');
  const [custom, setCustom] = useState('');
  const [customError, setCustomError] = useState<string | undefined>();
  const options = [...new Set([...PRESETS, ...value])].sort((a, b) => b - a);

  const toggle = (n: number) => {
    if (value.includes(n)) onChange(value.filter((x) => x !== n));
    else if (value.length >= MAX_REMINDER_OFFSETS)
      setCustomError(t('validation.offsetsMax', { max: MAX_REMINDER_OFFSETS }));
    else {
      setCustomError(undefined);
      onChange([...value, n].sort((a, b) => b - a));
    }
  };

  const addCustom = () => {
    const n = parseNumber(custom);
    if (n === null || !Number.isInteger(n) || n > MAX_REMINDER_DAYS) {
      setCustomError(t('offsets.customInvalid', { max: MAX_REMINDER_DAYS }));
      return;
    }
    setCustom('');
    if (!value.includes(n)) toggle(n);
    else setCustomError(undefined);
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.chips}>
        {options.map((n) => (
          <Chip
            key={n}
            label={offsetLabel(t, n)}
            selected={value.includes(n)}
            onPress={() => toggle(n)}
          />
        ))}
      </View>
      <View style={styles.custom}>
        <View style={styles.flex}>
          <TextField
            label={t('offsets.customLabel')}
            value={custom}
            onChangeText={setCustom}
            keyboardType="number-pad"
            placeholder={t('offsets.customPlaceholder')}
            error={customError}
          />
        </View>
        <Button
          title={t('actions.add')}
          variant="secondary"
          onPress={addCustom}
          accessibilityLabel={t('offsets.addCustom')}
        />
      </View>
      {error ? (
        <AppText variant="caption" accessibilityRole="alert">
          {error}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.md },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  custom: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm },
  flex: { flex: 1 },
});
