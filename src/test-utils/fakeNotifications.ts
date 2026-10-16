import type {
  NotificationAdapter,
  PermissionState,
  ScheduleRequest,
} from '@/services/notifications/adapter';

export interface FakeNotificationAdapter extends NotificationAdapter {
  permission: PermissionState;
  /** Permission the next requestPermission() call resolves to. */
  nextRequestResult: PermissionState;
  store: Map<string, ScheduleRequest>;
  scheduleCalls: number;
  cancelCalls: number;
  requestCalls: number;
}

export function createFakeNotifications(
  permission: PermissionState = 'granted',
): FakeNotificationAdapter {
  const fake: FakeNotificationAdapter = {
    permission,
    nextRequestResult: 'granted',
    store: new Map(),
    scheduleCalls: 0,
    cancelCalls: 0,
    requestCalls: 0,
    async getPermission() {
      return fake.permission;
    },
    async requestPermission() {
      fake.requestCalls++;
      fake.permission = fake.nextRequestResult;
      return fake.permission;
    },
    async getScheduled() {
      return [...fake.store.values()].map((r) => ({ id: r.id, fingerprint: r.fingerprint }));
    },
    async schedule(r) {
      fake.scheduleCalls++;
      fake.store.set(r.id, r); // same id replaces, as on the real OS
    },
    async cancel(id) {
      fake.cancelCalls++;
      fake.store.delete(id);
    },
  };
  return fake;
}
