import React, { useEffect, useRef } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppText } from '@/components/Text';
import type { DefaultsProfile } from '@/domain/smartDefaults';
import { displayStorage } from '@/i18n/labels';
import { haptics } from '@/services/haptics';
import { MIN_TOUCH, radius, spacing } from '@/theme';
import { useTheme } from '@/theme/useTheme';

interface Props {
  suggestions: DefaultsProfile[];
  /** What the user typed; shown on the "new product" row. */
  query: string;
  onPick: (profile: DefaultsProfile) => void;
  onNewProduct: () => void;
}

/** Products the user has tracked before that match the name being typed. Quiet, inline, never a new screen. */
export function SuggestionList({ suggestions, query, onPick, onNewProduct }: Props) {
  const { colors } = useTheme();
  const { t, i18n } = useTranslation(['products', 'common']);
  const count = suggestions.length;
  const shown = useRef(false);
  // Say it once when the list appears; a live region would repeat the whole list on every keystroke.
  useEffect(() => {
    if (count > 0 && !shown.current) {
      AccessibilityInfo.announceForAccessibility(t('form.suggest.available', { count }));
    }
    shown.current = count > 0;
  }, [count, t]);
  if (count === 0) return null;

  const row = (
    testID: string,
    hint: string,
    onPress: () => void,
    children: React.ReactNode,
    last = false,
  ) => (
    <Pressable
      key={testID}
      testID={testID}
      accessibilityRole="button"
      accessibilityHint={hint}
      onPress={() => {
        haptics.select();
        onPress();
      }}
      style={({ pressed }) => [
        styles.row,
        { borderBottomColor: colors.border, opacity: pressed ? 0.7 : 1 },
        last && styles.last,
      ]}
    >
      {children}
    </Pressable>
  );

  return (
    <View style={[styles.box, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      {suggestions.map((p) => {
        const parts = [
          p.label,
          t(`common:categories.${p.category}`, { defaultValue: p.category }),
          p.storageLocation ? displayStorage(i18n, p.storageLocation) : null,
        ].filter(Boolean);
        return row(
          `suggestion-${p.key}`,
          t('form.suggest.rowHint'),
          () => onPick(p),
          <AppText numberOfLines={1}>{parts.join(' · ')}</AppText>,
        );
      })}
      {row(
        'suggestion-new',
        t('form.suggest.newHint'),
        onNewProduct,
        <AppText muted numberOfLines={1}>
          {t('form.suggest.newProduct', { name: query.trim() })}
        </AppText>,
        true,
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderWidth: 1, borderRadius: radius.md, overflow: 'hidden' },
  row: {
    minHeight: MIN_TOUCH,
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  last: { borderBottomWidth: 0 },
});
