import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import type { ExpiryStatus, Severity } from '@/domain/status';
import { useFormat } from '@/i18n/useFormat';
import { radius, spacing } from '@/theme';
import { useTheme } from '@/theme/useTheme';
import { AppText } from './Text';

const ICONS: Record<Severity, keyof typeof Ionicons.glyphMap> = {
  danger: 'alert-circle',
  warning: 'time',
  ok: 'checkmark-circle',
  neutral: 'ellipse-outline',
};

/** Colour + icon + text, so status never depends on colour alone. */
export function StatusBadge({ status }: { status: ExpiryStatus }) {
  const { colors } = useTheme();
  const f = useFormat();
  const label = f.msg(status.label);
  const map = {
    danger: { fg: colors.danger, bg: colors.dangerBg },
    warning: { fg: colors.warning, bg: colors.warningBg },
    ok: { fg: colors.ok, bg: colors.okBg },
    neutral: { fg: colors.neutral, bg: colors.neutralBg },
  }[status.severity];
  return (
    <View style={[styles.badge, { backgroundColor: map.bg }]} accessible accessibilityLabel={label}>
      <Ionicons name={ICONS[status.severity]} size={16} color={map.fg} />
      <AppText variant="label" color={map.fg}>
        {label}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: spacing.xs,
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.pill,
  },
});
