export type PermissionState = 'granted' | 'denied' | 'undetermined';

export interface ScheduledReminder {
  id: string;
  fingerprint: string | null;
}

export interface ScheduleRequest {
  id: string;
  title: string;
  body: string;
  fireAt: Date;
  productId: string;
  fingerprint: string;
}

/** Everything the app needs from the OS notification system. Faked in tests. */
export interface NotificationAdapter {
  getPermission(): Promise<PermissionState>;
  requestPermission(): Promise<PermissionState>;
  getScheduled(): Promise<ScheduledReminder[]>;
  schedule(request: ScheduleRequest): Promise<void>;
  cancel(id: string): Promise<void>;
}
