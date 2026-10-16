import React, { useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Ionicons } from '@expo/vector-icons';

import { dateToString, displayDate, stringToPickerDate } from '@/domain/dates';
import type { DateString } from '@/domain/types';
import { MIN_TOUCH, radius, spacing } from '@/theme';
import { useTheme } from '@/theme/useTheme';
import { AppText } from './Text';

interface Props {
  label: string;
  value: DateString;
  onChange: (value: DateString) => void;
  error?: string;
  hint?: string;
  required?: boolean;
  /** Shows a "Clear" action for optional dates. */
  clearable?: boolean;
  testID?: string;
}

export function DateField({
  label,
  value,
  onChange,
  error,
  hint,
  required,
  clearable,
  testID,
}: Props) {
  const { colors, isDark } = useTheme();
  const [iosOpen, setIosOpen] = useState(false);
  const pickerValue = value ? stringToPickerDate(value) : new Date();

  const open = () => {
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value: pickerValue,
        mode: 'date',
        onChange: (event, date) => {
          if (event.type === 'set' && date) onChange(dateToString(date));
        },
      });
    } else {
      setIosOpen((v) => !v);
    }
  };

  return (
    <View style={styles.wrap}>
      <AppText variant="label">
        {label}
        {required ? ' *' : ''}
      </AppText>
      <View style={styles.row}>
        <Pressable
          testID={testID}
          onPress={open}
          accessibilityRole="button"
          accessibilityLabel={`${label}${required ? ', required' : ''}: ${value ? displayDate(value) : 'not set'}. Double tap to choose a date.`}
          style={[
            styles.input,
            { backgroundColor: colors.surface, borderColor: error ? colors.danger : colors.border },
          ]}
        >
          <Ionicons name="calendar-outline" size={20} color={colors.textMuted} />
          <AppText muted={!value}>{value ? displayDate(value) : 'Choose a date'}</AppText>
        </Pressable>
        {clearable && value ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Clear ${label}`}
            onPress={() => onChange('')}
            style={styles.clear}
          >
            <AppText variant="label" color={colors.primary}>
              Clear
            </AppText>
          </Pressable>
        ) : null}
      </View>
      {Platform.OS === 'ios' && iosOpen ? (
        <DateTimePicker
          value={pickerValue}
          mode="date"
          display="inline"
          themeVariant={isDark ? 'dark' : 'light'}
          onChange={(_e, date) => {
            if (date) onChange(dateToString(date));
          }}
        />
      ) : null}
      {error ? (
        <AppText variant="caption" color={colors.danger} accessibilityRole="alert">
          {error}
        </AppText>
      ) : hint ? (
        <AppText variant="caption" muted>
          {hint}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  input: {
    flex: 1,
    minHeight: MIN_TOUCH,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
  },
  clear: {
    minHeight: MIN_TOUCH,
    minWidth: MIN_TOUCH,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
