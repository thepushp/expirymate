import React, { type ReactElement } from 'react';
import { render } from '@testing-library/react-native';

import type { Db } from '@/database/db';
import { ProductRepository } from '@/database/repositories/productRepository';
import { SettingsRepository } from '@/database/repositories/settingsRepository';
import type { Product, Settings } from '@/domain/types';
import { AppProvider, useApp } from '@/features/app/AppProvider';
import type { PermissionState } from '@/services/notifications/adapter';
import { createFakeFiles } from './fakeFiles';
import { createFakeNotifications } from './fakeNotifications';
import { NOW } from './fixtures';
import { mockParams, resetRouter } from './router';
import { BarcodeCacheRepository } from '@/database/repositories/barcodeCacheRepository';
import { createProductLookupService } from '@/services/lookup/productLookupService';
import { cameraControl } from './camera';
import { ocrControl } from './ocr';
import { createFakeProvider, type FakeProvider } from './fakeProvider';
import { createMigratedTestDb } from './testDb';

function Gate({ children }: { children: React.ReactNode }) {
  return useApp().ready ? <>{children}</> : null;
}

interface Options {
  products?: Product[];
  settings?: Partial<Settings>;
  permission?: PermissionState;
  now?: Date;
  /** Device language codes, most preferred first. */
  deviceLanguages?: string[];
  /** Fake product database behind the real cache + lookup service. */
  provider?: FakeProvider;
  /** Reuse an existing database (to test persistence across "restarts"). */
  db?: Db;
  /** Route params, e.g. { id } for the detail/edit screens. */
  params?: Record<string, string>;
}

/** Renders a screen against a real SQLite database, fake OS notifications and a fixed clock. */
export async function renderApp(ui: ReactElement, opts: Options = {}) {
  resetRouter();
  cameraControl.reset();
  ocrControl.reset();
  Object.assign(mockParams, opts.params);
  const db = opts.db ?? (await createMigratedTestDb());
  const productRepo = new ProductRepository(db);
  for (const p of opts.products ?? []) await productRepo.insert(p);
  if (opts.settings) await new SettingsRepository(db).update(opts.settings);
  const notifications = createFakeNotifications(opts.permission ?? 'granted');
  const files = createFakeFiles();
  const nowDate = opts.now ?? NOW;
  const provider = opts.provider ?? createFakeProvider();
  const lookup = createProductLookupService({
    provider,
    cache: new BarcodeCacheRepository(db),
    now: () => nowDate,
  });
  const services = {
    db,
    notifications,
    files,
    lookup,
    now: () => nowDate,
    deviceLanguages: () => opts.deviceLanguages ?? ['en'],
  };
  const utils = await render(
    <AppProvider services={services}>
      <Gate>{ui}</Gate>
    </AppProvider>,
  );
  return { ...utils, db, productRepo, notifications, files, services, provider };
}
