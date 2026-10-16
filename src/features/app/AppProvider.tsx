import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { I18nextProvider } from 'react-i18next';
import { AppState } from 'react-native';

import type { Db } from '@/database/db';
import { ProductRepository } from '@/database/repositories/productRepository';
import { SettingsRepository } from '@/database/repositories/settingsRepository';
import { localDateOf } from '@/domain/dates';
import { msg, type Msg } from '@/domain/messages';
import { createI18n, createTranslator, resolveLanguage } from '@/i18n';
import {
  canTransition,
  consumeQuantity,
  setQuantity as validateQuantity,
} from '@/domain/lifecycle';
import { applyEdit, buildProduct } from '@/domain/products';
import {
  DEFAULT_SETTINGS,
  type DateString,
  type Language,
  type Lifecycle,
  type Product,
  type ProductInput,
  type Settings,
} from '@/domain/types';
import type { FileService } from '@/services/files';
import type { ProductLookupService } from '@/services/lookup/productLookupService';
import type { NotificationAdapter, PermissionState } from '@/services/notifications/adapter';
import {
  channelFor,
  createSerialRunner,
  reconcileReminders,
} from '@/services/notifications/reconcile';

export interface AppServices {
  db: Db;
  notifications: NotificationAdapter;
  files: FileService;
  lookup: ProductLookupService;
  /** Device language codes in order of preference, e.g. ["hi", "en"]. */
  deviceLanguages: () => string[];
  /** Injectable clock so tests are deterministic. */
  now: () => Date;
}

export type ActionResult = { ok: true } | { ok: false; error: Msg };

export interface AppContextValue {
  ready: boolean;
  loadError: string | null;
  products: Product[];
  settings: Settings;
  today: DateString;
  permission: PermissionState;
  /** The language currently shown: a saved choice, else the device language, else English. */
  language: Language;
  services: AppServices;
  addProduct(input: ProductInput): Promise<Product>;
  updateProduct(id: string, input: ProductInput): Promise<ActionResult>;
  deleteProduct(id: string): Promise<void>;
  setLifecycle(id: string, status: Lifecycle): Promise<ActionResult>;
  consumeAmount(id: string, amount: number): Promise<ActionResult>;
  setQuantity(id: string, quantity: number): Promise<ActionResult>;
  importProducts(
    products: Product[],
    replaceExisting: boolean,
  ): Promise<{ added: number; replaced: number; skipped: number }>;
  updateSettings(patch: Partial<Settings>): Promise<void>;
  requestNotificationPermission(): Promise<PermissionState>;
  reload(): Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside <AppProvider>');
  return ctx;
}

const msUntilNextMidnight = (now: Date) =>
  new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1).getTime() - now.getTime();

export function AppProvider({
  services,
  children,
}: {
  services: AppServices;
  children: ReactNode;
}) {
  const { db, notifications, now } = services;
  const i18n = useMemo(() => createI18n('en'), []);
  const [language, setLanguage] = useState<Language>('en');
  const productRepo = useMemo(() => new ProductRepository(db), [db]);
  const settingsRepo = useMemo(() => new SettingsRepository(db), [db]);
  const runSerial = useMemo(() => createSerialRunner(), []);

  const [products, setProducts] = useState<Product[]>([]);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [today, setToday] = useState<DateString>(() => localDateOf(now()));
  const [permission, setPermission] = useState<PermissionState>('undetermined');
  const latest = useRef({ products, settings });
  useEffect(() => {
    latest.current = { products, settings };
  });

  const syncReminders = useCallback(
    (nextProducts: Product[], nextSettings: Settings) =>
      runSerial(async () => {
        try {
          const result = await reconcileReminders(
            notifications,
            nextProducts,
            nextSettings,
            now(),
            createTranslator(i18n),
          );
          setPermission(result.permission);
        } catch (e) {
          console.error('Reminder reconcile failed', e);
        }
      }),
    [notifications, now, runSerial, i18n],
  );

  const load = useCallback(async () => {
    const [p, s] = await Promise.all([productRepo.listAll(), settingsRepo.get()]);
    const lang = resolveLanguage(s.language, services.deviceLanguages());
    await i18n.changeLanguage(lang);
    setLanguage(lang);
    setProducts(p);
    setSettings(s);
    return { p, s };
  }, [productRepo, settingsRepo, i18n, services]);

  const reloadAndSync = useCallback(async () => {
    const { p, s } = await load();
    await syncReminders(p, s);
  }, [load, syncReminders]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { p, s } = await load();
        if (cancelled) return;
        setToday(localDateOf(now()));
        setReady(true);
        await syncReminders(p, s);
      } catch (e) {
        console.error('Failed to load data', e);
        if (!cancelled)
          setLoadError(e instanceof Error ? e.message : 'Could not open the database.');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [load, syncReminders, now]);

  // Refresh "today" and re-reconcile when returning to the foreground.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      setToday(localDateOf(now()));
      syncReminders(latest.current.products, latest.current.settings);
    });
    return () => sub.remove();
  }, [now, syncReminders]);

  // Roll "today" over at local midnight while the app stays open.
  useEffect(() => {
    const timer = setTimeout(() => setToday(localDateOf(now())), msUntilNextMidnight(now()));
    return () => clearTimeout(timer);
  }, [today, now]);

  const value = useMemo<AppContextValue>(
    () => ({
      ready,
      loadError,
      products,
      settings,
      today,
      permission,
      language,
      services,
      async addProduct(input) {
        const product = buildProduct(input, now());
        await productRepo.insert(product);
        await reloadAndSync();
        return product;
      },
      async updateProduct(id, input) {
        const existing = await productRepo.getById(id);
        if (!existing) return { ok: false, error: msg('common:errors.productMissing') };
        await productRepo.update(applyEdit(existing, input, now()));
        await reloadAndSync();
        return { ok: true };
      },
      async deleteProduct(id) {
        await productRepo.delete(id);
        await reloadAndSync();
      },
      async setLifecycle(id, status) {
        const existing = await productRepo.getById(id);
        if (!existing) return { ok: false, error: msg('common:errors.productMissing') };
        if (!canTransition(existing.status, status)) {
          return { ok: false, error: msg('common:errors.transitionBlocked') };
        }
        await productRepo.setStatus(id, status, now().toISOString());
        await reloadAndSync();
        return { ok: true };
      },
      async consumeAmount(id, amount) {
        const existing = await productRepo.getById(id);
        if (!existing) return { ok: false, error: msg('common:errors.productMissing') };
        const result = consumeQuantity(existing, amount);
        if (!result.ok) return result;
        const iso = now().toISOString();
        await productRepo.setQuantity(id, result.quantity, iso);
        if (result.depleted) await productRepo.setStatus(id, 'consumed', iso);
        await reloadAndSync();
        return { ok: true };
      },
      async setQuantity(id, quantity) {
        const result = validateQuantity(quantity);
        if (!result.ok) return result;
        await productRepo.setQuantity(id, result.quantity, now().toISOString());
        await reloadAndSync();
        return { ok: true };
      },
      async importProducts(list, replaceExisting) {
        const counts = await productRepo.importMany(list, replaceExisting);
        await reloadAndSync();
        return counts;
      },
      async updateSettings(patch) {
        const next = await settingsRepo.update(patch);
        const lang = resolveLanguage(next.language, services.deviceLanguages());
        await i18n.changeLanguage(lang);
        setLanguage(lang);
        setSettings(next);
        await syncReminders(latest.current.products, next);
      },
      async requestNotificationPermission() {
        const result = await notifications.requestPermission(channelFor(createTranslator(i18n)));
        setPermission(result);
        await syncReminders(latest.current.products, latest.current.settings);
        return result;
      },
      reload: reloadAndSync,
    }),
    [
      ready,
      loadError,
      products,
      settings,
      today,
      permission,
      language,
      i18n,
      services,
      now,
      notifications,
      productRepo,
      settingsRepo,
      reloadAndSync,
      syncReminders,
    ],
  );

  return (
    <AppContext.Provider value={value}>
      <I18nextProvider i18n={i18n}>{children}</I18nextProvider>
    </AppContext.Provider>
  );
}
