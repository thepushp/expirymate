import { useCallback } from 'react';
import { BackHandler } from 'react-native';
import { useFocusEffect } from 'expo-router';

import { showToast } from '@/components/Toast';

/** How long after the warning a second Back press still counts as "yes, leave". */
export const EXIT_CONFIRM_MS = 2000;

/**
 * Android's Back button closes the app from its first screen. That is easy to do by accident, so the first press
 * only shows `message`; a second press within two seconds leaves. Only active while the screen is focused, so Back
 * on any other screen keeps going back as usual.
 */
export function useDoubleBackToExit(message: string): void {
  useFocusEffect(
    useCallback(() => {
      let lastPress = 0;
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        const now = Date.now();
        if (now - lastPress < EXIT_CONFIRM_MS) return false; // let Android leave the app
        lastPress = now;
        showToast(message);
        return true;
      });
      return () => subscription.remove();
    }, [message]),
  );
}
