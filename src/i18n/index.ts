import { createInstance, type i18n as I18n } from 'i18next';

import type { Translator } from '@/domain/messages';
import { SUPPORTED_LANGUAGES, type Language } from '@/domain/types';
import enCommon from './locales/en/common.json';
import enDashboard from './locales/en/dashboard.json';
import enInventory from './locales/en/inventory.json';
import enNotifications from './locales/en/notifications.json';
import enProducts from './locales/en/products.json';
import enScan from './locales/en/scan.json';
import enSettings from './locales/en/settings.json';
import hiCommon from './locales/hi/common.json';
import hiDashboard from './locales/hi/dashboard.json';
import hiInventory from './locales/hi/inventory.json';
import hiNotifications from './locales/hi/notifications.json';
import hiProducts from './locales/hi/products.json';
import hiScan from './locales/hi/scan.json';
import hiSettings from './locales/hi/settings.json';

export const NAMESPACES = [
  'common',
  'dashboard',
  'inventory',
  'notifications',
  'products',
  'scan',
  'settings',
] as const;
export const FALLBACK_LANGUAGE: Language = 'en';

export const resources = {
  en: {
    common: enCommon,
    dashboard: enDashboard,
    inventory: enInventory,
    notifications: enNotifications,
    products: enProducts,
    scan: enScan,
    settings: enSettings,
  },
  hi: {
    common: hiCommon,
    dashboard: hiDashboard,
    inventory: hiInventory,
    notifications: hiNotifications,
    products: hiProducts,
    scan: hiScan,
    settings: hiSettings,
  },
} as const;

/** Language names are always shown in their own script so a user can find their language in any UI language. */
export const LANGUAGE_NAMES: Record<Language, string> = { en: 'English', hi: 'हिंदी' };

export function isSupportedLanguage(code: unknown): code is Language {
  return typeof code === 'string' && (SUPPORTED_LANGUAGES as readonly string[]).includes(code);
}

/** A saved choice wins; otherwise the first supported device language; otherwise English. */
export function resolveLanguage(
  stored: Language | null,
  deviceLanguageCodes: readonly string[],
): Language {
  if (stored && isSupportedLanguage(stored)) return stored;
  for (const code of deviceLanguageCodes) {
    const base = code.toLowerCase().split(/[-_]/)[0];
    if (isSupportedLanguage(base)) return base;
  }
  return FALLBACK_LANGUAGE;
}

/** Creates an isolated instance with all bundled resources, ready synchronously. */
export function createI18n(language: Language = FALLBACK_LANGUAGE): I18n {
  const instance = createInstance();
  void instance.init({
    lng: language,
    fallbackLng: FALLBACK_LANGUAGE,
    resources,
    ns: [...NAMESPACES],
    defaultNS: 'common',
    interpolation: { escapeValue: false },
    returnNull: false,
    initAsync: false,
  });
  return instance;
}

const MONTH_KEYS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11'];

/** "16 Oct 2026" / "16 अक्टू॰ 2026". Month names come from the dictionaries, so output does not depend on device ICU data. */
export function formatDisplayDate(i18n: I18n, date: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) return date;
  const month = i18n.t(`common:months.${MONTH_KEYS[Number(m[2]) - 1]}`);
  return `${Number(m[3])} ${month} ${m[1]}`;
}

/** Numbers keep Western digits in both languages (the common convention in Indian apps); only grouping/decimal vary. */
export function formatNumber(i18n: I18n, value: number): string {
  try {
    return new Intl.NumberFormat(i18n.language === 'hi' ? 'hi-IN-u-nu-latn' : 'en-IN', {
      maximumFractionDigits: 3,
    }).format(value);
  } catch {
    return String(value);
  }
}

export function createTranslator(i18n: I18n): Translator {
  const lng = i18n.language;
  const fixed = i18n.getFixedT(lng);
  return {
    t: (key, params) => String(fixed(key, params as never)),
    formatDate: (d) => formatDisplayDate(i18n, d),
  };
}
