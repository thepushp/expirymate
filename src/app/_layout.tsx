import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { Button } from '@/components/Button';
import { AppText } from '@/components/Text';
import { openAppDatabase } from '@/database/expoDb';
import { AppProvider, useApp, type AppServices } from '@/features/app/AppProvider';
import { useNotificationNavigation } from '@/features/notifications/useNotificationNavigation';
import { createFileService } from '@/services/files';
import {
  configureForegroundNotifications,
  createExpoNotificationAdapter,
} from '@/services/notifications/expoAdapter';
import { spacing } from '@/theme';
import { useTheme } from '@/theme/useTheme';

void SplashScreen.preventAutoHideAsync();
configureForegroundNotifications();

const now = () => new Date();

function Shell() {
  const { colors, isDark } = useTheme();
  const { ready, loadError } = useApp();
  useNotificationNavigation(ready);

  useEffect(() => {
    if (ready || loadError) void SplashScreen.hideAsync();
  }, [ready, loadError]);

  const navTheme = {
    ...DefaultTheme,
    dark: isDark,
    colors: {
      ...DefaultTheme.colors,
      primary: colors.primary,
      background: colors.background,
      card: colors.surface,
      text: colors.text,
      border: colors.border,
    },
  };

  if (loadError) return <StartupError message={loadError} />;
  if (!ready) return null;

  return (
    <ThemeProvider value={navTheme}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerTitleStyle: { fontWeight: '700' } }}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="product/[id]" options={{ title: 'Product' }} />
        <Stack.Screen name="product/form" options={{ title: 'Product' }} />
      </Stack>
    </ThemeProvider>
  );
}

function StartupError({ message }: { message: string }) {
  return (
    <View style={styles.error}>
      <AppText variant="heading">ExpiryMate could not start</AppText>
      <AppText muted>{message}</AppText>
      <AppText muted>
        Your data has not been changed. Close and reopen the app to try again.
      </AppText>
    </View>
  );
}

export default function RootLayout() {
  const [services, setServices] = useState<AppServices | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    openAppDatabase()
      .then((db) => {
        if (!cancelled) {
          setServices({
            db,
            notifications: createExpoNotificationAdapter(),
            files: createFileService(),
            now,
          });
        }
      })
      .catch((e: unknown) => {
        console.error('Database failed to open', e);
        if (cancelled) return;
        setError(e instanceof Error ? e.message : 'The database could not be opened.');
        void SplashScreen.hideAsync();
      });
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  if (error) {
    return (
      <View style={styles.error}>
        <AppText variant="heading">ExpiryMate could not start</AppText>
        <AppText>{error}</AppText>
        <Button
          title="Try again"
          onPress={() => {
            setError(null);
            setAttempt((a) => a + 1);
          }}
        />
      </View>
    );
  }
  if (!services) return null;

  return (
    <SafeAreaProvider>
      <AppProvider services={services}>
        <Shell />
      </AppProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  error: { flex: 1, justifyContent: 'center', padding: spacing.xl, gap: spacing.md },
});
