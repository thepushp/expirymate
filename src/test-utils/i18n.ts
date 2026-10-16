import type { Msg, Translator } from '@/domain/messages';
import type { Language } from '@/domain/types';
import { createI18n, createTranslator } from '@/i18n';

export function testTranslator(language: Language = 'en'): Translator {
  return createTranslator(createI18n(language));
}

const en = testTranslator('en');
/** English text for a domain message, for assertions. */
export const text = (m: Msg, tr: Translator = en): string => tr.t(m.key, m.params);
