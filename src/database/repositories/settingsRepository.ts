import { DEFAULT_SETTINGS, SUPPORTED_LANGUAGES, type Settings } from '@/domain/types';
import { validateReminderOffsets } from '@/domain/validation';
import type { Db } from '../db';

function sanitize(
  raw: Partial<Record<keyof Settings, unknown>>,
  base: Settings = DEFAULT_SETTINGS,
): Settings {
  const s: Settings = { ...base };
  const int = (v: unknown, min: number, max: number) =>
    typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : null;
  if (typeof raw.notificationsEnabled === 'boolean')
    s.notificationsEnabled = raw.notificationsEnabled;
  if (typeof raw.overdueRepeat === 'boolean') s.overdueRepeat = raw.overdueRepeat;
  if (
    Array.isArray(raw.defaultReminderOffsets) &&
    validateReminderOffsets(raw.defaultReminderOffsets) === null
  ) {
    s.defaultReminderOffsets = [...(raw.defaultReminderOffsets as number[])].sort((a, b) => b - a);
  }
  s.warningDays = int(raw.warningDays, 1, 60) ?? s.warningDays;
  s.reminderHour = int(raw.reminderHour, 0, 23) ?? s.reminderHour;
  s.reminderMinute = int(raw.reminderMinute, 0, 59) ?? s.reminderMinute;
  if (
    typeof raw.lowStockThreshold === 'number' &&
    raw.lowStockThreshold >= 0 &&
    raw.lowStockThreshold <= 1000
  ) {
    s.lowStockThreshold = raw.lowStockThreshold;
  }
  if (raw.language === null) s.language = null;
  else if (SUPPORTED_LANGUAGES.some((l) => l === raw.language))
    s.language = raw.language as Settings['language'];
  if (raw.theme === 'system' || raw.theme === 'light' || raw.theme === 'dark') s.theme = raw.theme;
  return s;
}

export class SettingsRepository {
  constructor(private readonly db: Db) {}

  async get(): Promise<Settings> {
    const rows = await this.db.getAllAsync<{ key: string; value: string }>(
      'SELECT key, value FROM settings',
    );
    const raw: Record<string, unknown> = {};
    for (const r of rows) {
      try {
        raw[r.key] = JSON.parse(r.value);
      } catch {
        // ignore corrupt value; default applies
      }
    }
    return sanitize(raw);
  }

  async update(patch: Partial<Settings>): Promise<Settings> {
    const next = sanitize(patch, await this.get());
    await this.db.withTransactionAsync(async () => {
      for (const [key, value] of Object.entries(next)) {
        await this.db.runAsync(
          'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
          [key, JSON.stringify(value)],
        );
      }
    });
    return next;
  }
}
