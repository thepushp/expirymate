import { planReminders, REMINDER_ID_PREFIX } from '@/domain/reminders';
import type { Product, Settings } from '@/domain/types';
import type { NotificationAdapter, PermissionState } from './adapter';

export interface ReconcileResult {
  permission: PermissionState;
  scheduled: number;
  cancelled: number;
  unchanged: number;
}

/**
 * Makes the OS schedule match the database. Idempotent: running it twice in a row changes nothing.
 * Without permission nothing is scheduled, and any of our stale reminders are removed.
 */
export async function reconcileReminders(
  adapter: NotificationAdapter,
  products: Product[],
  settings: Settings,
  now: Date,
): Promise<ReconcileResult> {
  const permission = await adapter.getPermission();
  const desired = permission === 'granted' ? planReminders(products, settings, now) : [];
  const desiredById = new Map(desired.map((r) => [r.id, r]));

  const existing = (await adapter.getScheduled()).filter((s) =>
    s.id.startsWith(REMINDER_ID_PREFIX),
  );
  const keep = new Set<string>();
  let cancelled = 0;
  for (const s of existing) {
    const want = desiredById.get(s.id);
    if (want && want.fingerprint === s.fingerprint && !keep.has(s.id)) keep.add(s.id);
    else {
      await adapter.cancel(s.id);
      cancelled++;
    }
  }

  let scheduled = 0;
  for (const r of desired) {
    if (keep.has(r.id)) continue;
    await adapter.schedule({
      id: r.id,
      title: r.title,
      body: r.body,
      fireAt: r.fireAt,
      productId: r.productId,
      fingerprint: r.fingerprint,
    });
    scheduled++;
  }
  return { permission, scheduled, cancelled, unchanged: keep.size };
}

/** Runs reconciles one at a time so overlapping triggers can never double-schedule. */
export function createSerialRunner() {
  let tail: Promise<unknown> = Promise.resolve();
  return <T>(task: () => Promise<T>): Promise<T> => {
    const run = tail.then(task, task);
    tail = run.catch(() => undefined);
    return run;
  };
}
