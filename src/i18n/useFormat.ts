import { useTranslation } from 'react-i18next';

import type { Msg } from '@/domain/messages';
import { formatDisplayDate, formatNumber } from './index';

/** Formatting + message translation bound to the current language. Re-renders when the language changes. */
export function useFormat() {
  const { t, i18n } = useTranslation();
  return {
    date: (d: string) => formatDisplayDate(i18n, d),
    number: (n: number) => formatNumber(i18n, n),
    msg: (m: Msg) => String(t(m.key, (m.params ?? {}) as never)),
    language: i18n.language,
  };
}
