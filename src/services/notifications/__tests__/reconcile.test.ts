import { createMigratedTestDb } from '@/test-utils/testDb';
import { createFakeNotifications } from '@/test-utils/fakeNotifications';
import { makeProduct, NOW } from '@/test-utils/fixtures';
import { ProductRepository } from '@/database/repositories/productRepository';
import { DEFAULT_SETTINGS } from '@/domain/types';
import { testTranslator } from '@/test-utils/i18n';
import { createSerialRunner, reconcileReminders } from '../reconcile';

const settings = DEFAULT_SETTINGS;
const tr = testTranslator('en');
const channel = { name: 'c', description: 'd' };

describe('reconcileReminders', () => {
  it('schedules the planned reminders once and is idempotent', async () => {
    const fake = createFakeNotifications();
    const p = makeProduct({ id: 'a', expiryDate: '2026-11-20' });
    const first = await reconcileReminders(fake, [p], settings, NOW, tr);
    expect(first).toMatchObject({ scheduled: 3, cancelled: 0, unchanged: 0 });
    const second = await reconcileReminders(fake, [p], settings, NOW, tr);
    const third = await reconcileReminders(fake, [p], settings, NOW, tr);
    expect(second).toMatchObject({ scheduled: 0, cancelled: 0, unchanged: 3 });
    expect(third).toMatchObject({ scheduled: 0, cancelled: 0, unchanged: 3 });
    expect(fake.store.size).toBe(3);
    expect(fake.scheduleCalls).toBe(3);
  });

  it('reschedules when the expiry date or reminder preferences change', async () => {
    const fake = createFakeNotifications();
    const p = makeProduct({ id: 'a', expiryDate: '2026-11-20' });
    await reconcileReminders(fake, [p], settings, NOW, tr);

    const moved = { ...p, expiryDate: '2026-11-25' };
    const r = await reconcileReminders(fake, [moved], settings, NOW, tr);
    expect(r).toMatchObject({ scheduled: 3, cancelled: 3 });
    expect(fake.store.get('em|a|d0')?.fireAt.getDate()).toBe(25);

    const fewer = { ...moved, reminderOffsets: [1] };
    const r2 = await reconcileReminders(fake, [fewer], settings, NOW, tr);
    expect([...fake.store.keys()]).toEqual(['em|a|d1']);
    expect(r2.cancelled).toBe(3);
  });

  it.each([
    ['consumed', { status: 'consumed' as const }],
    ['discarded', { status: 'discarded' as const }],
    ['reminders disabled', { remindersEnabled: false }],
  ])('cancels reminders when a product is %s', async (_n, change) => {
    const fake = createFakeNotifications();
    const p = makeProduct({ id: 'a', expiryDate: '2026-11-20' });
    await reconcileReminders(fake, [p], settings, NOW, tr);
    await reconcileReminders(fake, [{ ...p, ...change }], settings, NOW, tr);
    expect(fake.store.size).toBe(0);
  });

  it('cancels reminders for deleted products and when globally disabled', async () => {
    const fake = createFakeNotifications();
    const a = makeProduct({ id: 'a', expiryDate: '2026-11-20' });
    const b = makeProduct({ id: 'b', expiryDate: '2026-11-22' });
    await reconcileReminders(fake, [a, b], settings, NOW, tr);
    expect(fake.store.size).toBe(6);
    await reconcileReminders(fake, [b], settings, NOW, tr);
    expect([...fake.store.keys()].every((k) => k.startsWith('em|b|'))).toBe(true);
    await reconcileReminders(fake, [b], { ...settings, notificationsEnabled: false }, NOW, tr);
    expect(fake.store.size).toBe(0);
  });

  it('does nothing harmful without permission and recovers once granted', async () => {
    const fake = createFakeNotifications('denied');
    const p = makeProduct({ id: 'a', expiryDate: '2026-11-20' });
    const r = await reconcileReminders(fake, [p], settings, NOW, tr);
    expect(r).toMatchObject({ permission: 'denied', scheduled: 0 });
    fake.permission = 'granted';
    expect((await reconcileReminders(fake, [p], settings, NOW, tr)).scheduled).toBe(3);
  });

  it('leaves notifications that are not ours alone and cleans duplicates of stale ones', async () => {
    const fake = createFakeNotifications();
    fake.store.set('other-feature', {
      id: 'other-feature',
      title: 't',
      body: 'b',
      fireAt: NOW,
      productId: '',
      fingerprint: 'x',
      channel,
    });
    fake.store.set('em|gone|d3', {
      id: 'em|gone|d3',
      title: 't',
      body: 'b',
      fireAt: NOW,
      productId: 'gone',
      fingerprint: 'x',
      channel,
    });
    await reconcileReminders(fake, [], settings, NOW, tr);
    expect([...fake.store.keys()]).toEqual(['other-feature']);
  });

  it('survives app restarts by reading the database (integration)', async () => {
    const db = await createMigratedTestDb();
    const repo = new ProductRepository(db);
    await repo.insert(makeProduct({ id: 'a', expiryDate: '2026-11-20' }));
    const fake = createFakeNotifications();
    await reconcileReminders(fake, await repo.listAll(), settings, NOW, tr);
    // "restart": new reconcile from persisted data does not duplicate
    const r = await reconcileReminders(fake, await repo.listAll(), settings, NOW, tr);
    expect(r).toMatchObject({ scheduled: 0, unchanged: 3 });
    await repo.setStatus('a', 'consumed', NOW.toISOString());
    await reconcileReminders(fake, await repo.listAll(), settings, NOW, tr);
    expect(fake.store.size).toBe(0);
  });
});

describe('createSerialRunner', () => {
  it('runs tasks one at a time, in order, even after a failure', async () => {
    const run = createSerialRunner();
    const log: string[] = [];
    const slow = run(async () => {
      await new Promise((r) => setTimeout(r, 20));
      log.push('slow');
    });
    const failing = run(async () => {
      log.push('fail');
      throw new Error('x');
    });
    const fast = run(async () => {
      log.push('fast');
    });
    await expect(failing).rejects.toThrow('x');
    await Promise.all([slow, fast]);
    expect(log).toEqual(['slow', 'fail', 'fast']);
  });
});
