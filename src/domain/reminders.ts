import { addDays, localDateTime } from './dates';
import type { Translator } from './messages';
import {
  OVERDUE_REPEAT_INTERVAL_DAYS,
  OVERDUE_REPEAT_MAX,
  type Product,
  type Settings,
} from './types';

export const REMINDER_ID_PREFIX = 'em|';
/** iOS keeps at most 64 pending local notifications; stay below that on every platform. */
export const MAX_SCHEDULED_REMINDERS = 60;

export interface PlannedReminder {
  id: string;
  productId: string;
  fireAt: Date;
  title: string;
  body: string;
  /** Changes whenever time or content changes, so reconcile can detect stale schedules. */
  fingerprint: string;
}

export function reminderId(productId: string, kind: 'before' | 'overdue', n: number): string {
  return `${REMINDER_ID_PREFIX}${productId}|${kind === 'before' ? 'd' : 'o'}${n}`;
}

export function productIdFromReminderId(id: string): string | null {
  if (!id.startsWith(REMINDER_ID_PREFIX)) return null;
  const parts = id.slice(REMINDER_ID_PREFIX.length).split('|');
  return parts.length === 2 ? parts[0] : null;
}

function beforeContent(
  p: Product,
  offset: number,
  tr: Translator,
): { title: string; body: string } {
  const params = { name: p.name, date: tr.formatDate(p.expiryDate), count: offset };
  if (offset === 0) {
    return {
      title: tr.t('notifications:today.title', params),
      body: tr.t('notifications:today.body', params),
    };
  }
  if (offset === 1) {
    return {
      title: tr.t('notifications:tomorrow.title', params),
      body: tr.t('notifications:tomorrow.body', params),
    };
  }
  return {
    title: tr.t('notifications:soon.title', params),
    body: tr.t('notifications:soon.body', params),
  };
}

/**
 * Computes every reminder that should exist right now. Pure: no I/O, depends only on its inputs.
 * Reminders whose time has already passed are skipped. Only the soonest MAX_SCHEDULED_REMINDERS are returned.
 */
export function planReminders(
  products: Product[],
  settings: Settings,
  now: Date,
  tr: Translator,
): PlannedReminder[] {
  if (!settings.notificationsEnabled) return [];
  const planned: PlannedReminder[] = [];

  const push = (p: Product, id: string, date: string, content: { title: string; body: string }) => {
    const fireAt = localDateTime(date, settings.reminderHour, settings.reminderMinute);
    if (fireAt.getTime() <= now.getTime()) return;
    planned.push({
      id,
      productId: p.id,
      fireAt,
      ...content,
      fingerprint: `${fireAt.getTime()}|${content.title}|${content.body}`,
    });
  };

  for (const p of products) {
    if (p.status !== 'active' || !p.remindersEnabled) continue;
    for (const offset of new Set(p.reminderOffsets)) {
      push(
        p,
        reminderId(p.id, 'before', offset),
        addDays(p.expiryDate, -offset),
        beforeContent(p, offset, tr),
      );
    }
    if (settings.overdueRepeat) {
      for (let n = 1; n <= OVERDUE_REPEAT_MAX; n++) {
        push(
          p,
          reminderId(p.id, 'overdue', n),
          addDays(p.expiryDate, n * OVERDUE_REPEAT_INTERVAL_DAYS),
          {
            title: tr.t('notifications:overdue.title', { name: p.name }),
            body: tr.t('notifications:overdue.body', {
              name: p.name,
              date: tr.formatDate(p.expiryDate),
            }),
          },
        );
      }
    }
  }

  planned.sort((a, b) => a.fireAt.getTime() - b.fireAt.getTime() || a.id.localeCompare(b.id));
  return planned.slice(0, MAX_SCHEDULED_REMINDERS);
}
