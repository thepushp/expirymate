import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import Constants from 'expo-constants';
import { getLocales } from 'expo-localization';
import { StatusBar } from 'expo-status-bar';
import { I18nextProvider, useTranslation } from 'react-i18next';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { openAppDatabase } from '@/database/expoDb';
import { BarcodeCacheRepository } from '@/database/repositories/barcodeCacheRepository';
import { createI18n, resolveLanguage } from '@/i18n';
import { createOpenFoodFactsClient } from '@/services/lookup/openFoodFacts';
import { createProductLookupService } from '@/services/lookup/productLookupService';
import { AppProvider, useApp, type AppServices } from '@/features/app/AppProvider';
import { useNotificationNavigation } from '@/features/notifications/useNotificationNavigation';
import { createFileService } from '@/services/files';
import {
  configureForegroundNotifications,
  createExpoNotificationAdapter,
} from '@/services/notifications/expoAdapter';
import { ToastHost } from '@/components/Toast';
import { lightPalette, spacing } from '@/theme';
import { useTheme } from '@/theme/useTheme';

void SplashScreen.preventAutoHideAsync();
configureForegroundNotifications();

/**
 * Whatever screen the app opens on (a link, a reminder), Home is underneath it, so Back goes Home instead of
 * leaving the app.
 */
export const unstable_settings = { initialRouteName: '(tabs)' };

const now = () => new Date();
const deviceLanguages = () => getLocales().map((l) => l.languageCode ?? '');

/** Open Food Facts asks every client to identify itself as "AppName/Version (contact)". */
const USER_AGENT = `ExpiryMate/${Constants.expoConfig?.version ?? '1'} (${
  (Constants.expoConfig?.extra as { openFoodFactsContact?: string } | undefined)
    ?.openFoodFactsContact || 'contact not configured'
})`;

function createServices(db: Awaited<ReturnType<typeof openAppDatabase>>): AppServices {
  return {
    db,
    notifications: createExpoNotificationAdapter(),
    files: createFileService(),
    lookup: createProductLookupService({
      provider: createOpenFoodFactsClient({ userAgent: USER_AGENT }),
      cache: new BarcodeCacheRepository(db),
      now,
    }),
    now,
    deviceLanguages,
  };
}

function Shell() {
  const { colors, isDark } = useTheme();
  const { ready, loadError } = useApp();
  const { t } = useTranslation(['products', 'common']);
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
      card: colors.background,
      text: colors.text,
      border: colors.border,
    },
  };

  if (loadError) return <FatalError message={loadError} />;
  if (!ready) return null;

  return (
    <ThemeProvider value={navTheme}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerTitleStyle: { fontWeight: '700', color: colors.text },
          headerTintColor: colors.text,
          headerShadowVisible: false,
          headerStyle: { backgroundColor: colors.background },
          contentStyle: { backgroundColor: colors.background },
          animation: 'slide_from_right',
          animationDuration: 220,
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        {/* A normal screen above the tabs (a hidden tab would redirect away); Back returns to where you were. */}
        <Stack.Screen name="expired" options={{ title: t('common:tabs.expired') }} />
        <Stack.Screen name="product/[id]" options={{ title: t('products:screen.product') }} />
        <Stack.Screen name="product/form" options={{ title: t('products:screen.product') }} />
      </Stack>
      <ToastHost />
    </ThemeProvider>
  );
}

/**
 * Shown when the app cannot start. It renders outside AppProvider (no theme/settings yet), so it uses plain
 * React Native components and the device language.
 */
function FatalError({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const i18n = useMemo(() => createI18n(resolveLanguage(null, deviceLanguages())), []);
  return (
    <I18nextProvider i18n={i18n}>
      <FatalErrorBody message={message} onRetry={onRetry} />
    </I18nextProvider>
  );
}

function FatalErrorBody({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const { t } = useTranslation('common');
  return (
    <View style={styles.error}>
      <Text style={styles.errorTitle}>{t('errors.startupTitle')}</Text>
      <Text style={styles.errorText}>{message}</Text>
      <Text style={styles.errorText}>{t('errors.startupDataSafe')}</Text>
      {onRetry ? (
        <Pressable accessibilityRole="button" onPress={onRetry} style={styles.errorButton}>
          <Text style={styles.errorButtonText}>{t('errors.tryAgain')}</Text>
        </Pressable>
      ) : null}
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
          setServices(createServices(db));
        }
      })
      .catch((e: unknown) => {
        console.error('Database failed to open', e);
        if (cancelled) return;
        setError(e instanceof Error ? e.message : '');
        void SplashScreen.hideAsync();
      });
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  if (error !== null) {
    return (
      <FatalError
        message={error}
        onRetry={() => {
          setError(null);
          setAttempt((a) => a + 1);
        }}
      />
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
  error: {
    flex: 1,
    justifyContent: 'center',
    padding: spacing.xl,
    gap: spacing.md,
    backgroundColor: lightPalette.background,
  },
  errorTitle: { fontSize: 20, fontWeight: '700', color: lightPalette.text },
  errorText: { fontSize: 16, color: lightPalette.textMuted },
  errorButton: {
    minHeight: 48,
    borderRadius: 12,
    backgroundColor: lightPalette.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorButtonText: { color: lightPalette.onPrimary, fontSize: 17, fontWeight: '600' },
});
