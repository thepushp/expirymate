import React, { type ReactElement } from 'react';
import { render } from '@testing-library/react-native';

import { ProductRepository } from '@/database/repositories/productRepository';
import { SettingsRepository } from '@/database/repositories/settingsRepository';
import type { Product, Settings } from '@/domain/types';
import { AppProvider, useApp } from '@/features/app/AppProvider';
import type { PermissionState } from '@/services/notifications/adapter';
import { createFakeFiles } from './fakeFiles';
import { createFakeNotifications } from './fakeNotifications';
import { NOW } from './fixtures';
import { mockParams, resetRouter } from './router';
import { createMigratedTestDb } from './testDb';

function Gate({ children }: { children: React.ReactNode }) {
  return useApp().ready ? <>{children}</> : null;
}

interface Options {
  products?: Product[];
  settings?: Partial<Settings>;
  permission?: PermissionState;
  now?: Date;
  /** Route params, e.g. { id } for the detail/edit screens. */
  params?: Record<string, string>;
}

/** Renders a screen against a real SQLite database, fake OS notifications and a fixed clock. */
export async function renderApp(ui: ReactElement, opts: Options = {}) {
  resetRouter();
  Object.assign(mockParams, opts.params);
  const db = await createMigratedTestDb();
  const productRepo = new ProductRepository(db);
  for (const p of opts.products ?? []) await productRepo.insert(p);
  if (opts.settings) await new SettingsRepository(db).update(opts.settings);
  const notifications = createFakeNotifications(opts.permission ?? 'granted');
  const files = createFakeFiles();
  const nowDate = opts.now ?? NOW;
  const services = { db, notifications, files, now: () => nowDate };
  const utils = await render(
    <AppProvider services={services}>
      <Gate>{ui}</Gate>
    </AppProvider>,
  );
  return { ...utils, db, productRepo, notifications, files, services };
}
