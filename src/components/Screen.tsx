import React, { type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View, StyleSheet } from 'react-native';

import { spacing } from '@/theme';
import { useTheme } from '@/theme/useTheme';

interface Props {
  children: ReactNode;
  scroll?: boolean;
  /** Extra bottom padding, e.g. to clear a floating button. */
  bottomPadding?: number;
}

export function Screen({ children, scroll = true, bottomPadding = 0 }: Props) {
  const { colors } = useTheme();
  const padding = { padding: spacing.lg, paddingBottom: spacing.lg + bottomPadding };
  return (
    <KeyboardAvoidingView
      style={[styles.flex, { backgroundColor: colors.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      {scroll ? (
        <ScrollView
          contentContainerStyle={[padding, styles.gap]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
        >
          {children}
        </ScrollView>
      ) : (
        <View style={[styles.flex, padding, styles.gap]}>{children}</View>
      )}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({ flex: { flex: 1 }, gap: { gap: spacing.lg } });
