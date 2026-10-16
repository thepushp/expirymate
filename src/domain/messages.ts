/** A translatable message: domain code produces keys and params, never display text. Keys are "namespace:path". */
export interface Msg {
  key: string;
  params?: Record<string, string | number>;
}

export const msg = (key: string, params?: Record<string, string | number>): Msg =>
  params ? { key, params } : { key };

/** What the reminder planner needs from the i18n layer. */
export interface Translator {
  t(key: string, params?: Record<string, unknown>): string;
  formatDate(date: string): string;
}
