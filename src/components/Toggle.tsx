import React from 'react';
import { Switch, type SwitchProps } from 'react-native';

import { haptics } from '@/services/haptics';
import { useTheme } from '@/theme/useTheme';

/** A switch that follows the app theme instead of the platform's default accent colour. */
export function Toggle({ value, onValueChange, ...rest }: SwitchProps) {
  const { colors } = useTheme();
  return (
    <Switch
      {...rest}
      value={value}
      onValueChange={(v) => {
        haptics.select();
        onValueChange?.(v);
      }}
      trackColor={{ true: colors.primary, false: colors.border }}
      thumbColor={value ? colors.onPrimary : colors.textMuted}
      ios_backgroundColor={colors.border}
    />
  );
}
