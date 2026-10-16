import { openDatabaseAsync } from 'expo-sqlite';

import type { Db } from './db';
import { runMigrations } from './migrations';

export const DATABASE_NAME = 'expirymate.db';

export async function openAppDatabase(name: string = DATABASE_NAME): Promise<Db> {
  const native = await openDatabaseAsync(name);
  const db: Db = {
    execAsync: (sql) => native.execAsync(sql),
    runAsync: async (sql, params = []) => {
      const r = await native.runAsync(sql, params);
      return { changes: r.changes };
    },
    getAllAsync: <T>(sql: string, params: (string | number | null)[] = []) =>
      native.getAllAsync<T>(sql, params),
    getFirstAsync: <T>(sql: string, params: (string | number | null)[] = []) =>
      native.getFirstAsync<T>(sql, params),
    withTransactionAsync: (task) => native.withTransactionAsync(task),
  };
  await db.execAsync('PRAGMA journal_mode = WAL;');
  await runMigrations(db);
  return db;
}
