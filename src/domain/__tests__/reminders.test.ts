import { makeProduct, NOW } from '@/test-utils/fixtures';
import { MAX_SCHEDULED_REMINDERS, planReminders, productIdFromReminderId } from '../reminders';
import { testTranslator } from '@/test-utils/i18n';
import { DEFAULT_SETTINGS } from '../types';

const settings = { ...DEFAULT_SETTINGS };
const tr = testTranslator('en');

describe('planReminders', () => {
  it('plans 7/3/0 days before at the configured time with stable ids', () => {
    const p = makeProduct({ id: 'abc', name: 'Yogurt', expiryDate: '2026-11-01' });
    const plan = planReminders([p], settings, NOW, tr);
    expect(plan.map((r) => r.id)).toEqual(['em|abc|d7', 'em|abc|d3', 'em|abc|d0']);
    expect(plan.map((r) => r.fireAt.getDate())).toEqual([25, 29, 1]);
    expect(plan[0].fireAt.getHours()).toBe(9);
    expect(plan[0].title).toBe('Yogurt expires in 7 days');
    expect(plan[2].title).toBe('Yogurt expires today');
    expect(plan[2].body).toContain('1 Nov 2026');
    expect(productIdFromReminderId(plan[0].id)).toBe('abc');
  });

  it('skips reminders that are already in the past', () => {
    const p = makeProduct({ id: 'x', expiryDate: '2026-10-17' }); // 7d and 3d are past, 0d is tomorrow
    expect(planReminders([p], settings, NOW, tr).map((r) => r.id)).toEqual(['em|x|d0']);
    const today = makeProduct({ id: 'y', expiryDate: '2026-10-16' }); // 09:00 today < 10:00 now
    expect(planReminders([today], settings, NOW, tr)).toEqual([]);
  });

  it('is empty when globally disabled, per-product disabled, or not active', () => {
    const base = { expiryDate: '2027-01-01' };
    expect(
      planReminders([makeProduct(base)], { ...settings, notificationsEnabled: false }, NOW, tr),
    ).toEqual([]);
    expect(
      planReminders([makeProduct({ ...base, remindersEnabled: false })], settings, NOW, tr),
    ).toEqual([]);
    expect(
      planReminders([makeProduct({ ...base, status: 'consumed' })], settings, NOW, tr),
    ).toEqual([]);
    expect(
      planReminders([makeProduct({ ...base, status: 'discarded' })], settings, NOW, tr),
    ).toEqual([]);
  });

  it('uses per-product custom offsets', () => {
    const p = makeProduct({ id: 'c', expiryDate: '2026-12-31', reminderOffsets: [30, 1] });
    const plan = planReminders([p], settings, NOW, tr);
    expect(plan.map((r) => r.id)).toEqual(['em|c|d30', 'em|c|d1']);
    expect(plan[1].title).toBe(`${p.name} expires tomorrow`);
    expect([plan[0].fireAt.getMonth(), plan[0].fireAt.getDate()]).toEqual([11, 1]); // 31 Dec - 30 days
  });

  it('adds limited overdue repeats only when enabled', () => {
    const p = makeProduct({ id: 'o', expiryDate: '2026-10-14', reminderOffsets: [] });
    expect(planReminders([p], settings, NOW, tr)).toEqual([]);
    const plan = planReminders([p], { ...settings, overdueRepeat: true }, NOW, tr);
    expect(plan.map((r) => r.id)).toEqual(['em|o|o1', 'em|o|o2']); // 17 Oct and 20 Oct, never more
    expect(plan[1].title).toBe(`${p.name} has expired`);
  });

  it('caps the schedule at the soonest reminders', () => {
    const many = Array.from({ length: 40 }, (_, i) =>
      makeProduct({ expiryDate: `2027-01-${String((i % 28) + 1).padStart(2, '0')}` }),
    );
    const plan = planReminders(many, settings, NOW, tr);
    expect(plan).toHaveLength(MAX_SCHEDULED_REMINDERS);
    const times = plan.map((r) => r.fireAt.getTime());
    expect([...times].sort((a, b) => a - b)).toEqual(times);
  });

  it('changes the fingerprint when the date or name changes', () => {
    const a = planReminders(
      [makeProduct({ id: 'f', name: 'A', expiryDate: '2026-12-01' })],
      settings,
      NOW,
      tr,
    );
    const b = planReminders(
      [makeProduct({ id: 'f', name: 'B', expiryDate: '2026-12-01' })],
      settings,
      NOW,
      tr,
    );
    const c = planReminders(
      [makeProduct({ id: 'f', name: 'A', expiryDate: '2026-12-02' })],
      settings,
      NOW,
      tr,
    );
    expect(a[0].id).toBe(b[0].id);
    expect(a[0].fingerprint).not.toBe(b[0].fingerprint);
    expect(a[0].fingerprint).not.toBe(c[0].fingerprint);
  });

  it('writes notification text in the selected language and changes the fingerprint with it', () => {
    const p = makeProduct({ id: 'l', name: 'Milk', expiryDate: '2026-11-01' });
    const en = planReminders([p], settings, NOW, testTranslator('en'));
    const hi = planReminders([p], settings, NOW, testTranslator('hi'));
    expect(en.map((r) => r.id)).toEqual(hi.map((r) => r.id)); // stable ids across languages
    expect(en[0].title).toBe('Milk expires in 7 days');
    expect(hi[0].title).toBe('Milk 7 दिन में समाप्त होगा');
    expect(hi[2].title).toBe('Milk आज समाप्त हो रहा है');
    expect(hi[2].body).toContain('1 नव॰ 2026');
    expect(en[0].fingerprint).not.toBe(hi[0].fingerprint);
  });
});
