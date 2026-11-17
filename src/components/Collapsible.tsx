import React, { useState, type ReactNode } from 'react';
import { LayoutAnimation, Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { spacing } from '@/theme';
import { useTheme } from '@/theme/useTheme';
import { AppText } from './Text';

interface Props {
  title: string;
  children: ReactNode;
  /** Initial state; later changes are ignored unless `forceOpen` turns true. */
  defaultOpen?: boolean;
  /** Opens the section (e.g. when a hidden field has an error). Never closes it. */
  forceOpen?: boolean;
  testID?: string;
}

/** Progressive disclosure: a quiet header that reveals optional content. */
export function Collapsible({ title, children, defaultOpen = false, forceOpen, testID }: Props) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(defaultOpen);
  const [forced, setForced] = useState(false);
  if (forceOpen && !forced) {
    setForced(true);
    setOpen(true);
  }
  const toggle = () => {
    LayoutAnimation.configureNext(LayoutAnimation.create(180, 'easeInEaseOut', 'opacity'));
    setOpen((v) => !v);
  };
  return (
    <View style={styles.wrap}>
      <Pressable
        testID={testID}
        onPress={toggle}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={title}
        style={({ pressed }) => [styles.header, { opacity: pressed ? 0.7 : 1 }]}
      >
        <AppText variant="subheading" color={colors.primary}>
          {title}
        </AppText>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={colors.primary} />
      </Pressable>
      {open ? <View style={styles.body}>{children}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.sm },
  header: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  body: { gap: spacing.lg },
});
