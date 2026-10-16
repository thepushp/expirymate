import { DatabaseSync } from 'node:sqlite';

import type { Db, SqlValue } from '@/database/db';
import { runMigrations } from '@/database/migrations';

/** A real SQLite database (node:sqlite) behind the app's Db interface. Pass a path to test persistence. */
export function createTestDb(path: string = ':memory:'): Db {
  const sqlite = new DatabaseSync(path);
  let depth = 0;
  const db: Db = {
    execAsync: async (sql) => {
      sqlite.exec(sql);
    },
    runAsync: async (sql, params: SqlValue[] = []) => {
      const r = sqlite.prepare(sql).run(...params);
      return { changes: Number(r.changes) };
    },
    getAllAsync: async <T>(sql: string, params: SqlValue[] = []) =>
      sqlite.prepare(sql).all(...params) as T[],
    getFirstAsync: async <T>(sql: string, params: SqlValue[] = []) =>
      (sqlite.prepare(sql).get(...params) as T | undefined) ?? null,
    withTransactionAsync: async (task) => {
      if (depth > 0) return task();
      sqlite.exec('BEGIN');
      depth++;
      try {
        await task();
        sqlite.exec('COMMIT');
      } catch (e) {
        sqlite.exec('ROLLBACK');
        throw e;
      } finally {
        depth--;
      }
    },
  };
  (db as Db & { close: () => void }).close = () => sqlite.close();
  return db;
}

export async function createMigratedTestDb(path?: string): Promise<Db> {
  const db = createTestDb(path);
  await runMigrations(db);
  return db;
}

export function closeTestDb(db: Db): void {
  (db as Db & { close?: () => void }).close?.();
}
