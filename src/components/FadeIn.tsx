import React, { useEffect, useState, type ReactNode } from 'react';
import { Animated, type StyleProp, type ViewStyle } from 'react-native';

interface Props {
  children: ReactNode;
  /** Stagger index; each step adds a small delay. Keep small lists only. */
  index?: number;
  style?: StyleProp<ViewStyle>;
}

/** Lightweight enter animation: a short fade and 8px rise. Never blocks interaction. */
export function FadeIn({ children, index = 0, style }: Props) {
  const [v] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.timing(v, {
      toValue: 1,
      duration: 220,
      delay: Math.min(index, 6) * 35,
      useNativeDriver: true,
    }).start();
  }, [v, index]);
  return (
    <Animated.View
      style={[
        {
          opacity: v,
          transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }],
        },
        style,
      ]}
    >
      {children}
    </Animated.View>
  );
}
