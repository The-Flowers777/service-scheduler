import type { SQLiteDatabase } from 'expo-sqlite';
import { SCHEMA_SQL } from './schema.ts';

export const SCHEMA_VERSION = 1;

export interface Migration {
  version: number;
  name: string;
  sql: string;
}

/** 版本化迁移：只向前、事务内执行；后续变更追加新版本即可。 */
export const MIGRATIONS: Migration[] = [
  { version: 1, name: 'initial', sql: SCHEMA_SQL },
];

export async function getCurrentVersion(db: SQLiteDatabase): Promise<number> {
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version;');
  return row?.user_version ?? 0;
}

export async function runMigrations(db: SQLiteDatabase): Promise<void> {
  await db.withTransactionAsync(async () => {
    const current = await getCurrentVersion(db);
    for (const migration of MIGRATIONS) {
      if (migration.version <= current) continue;
      await db.execAsync(migration.sql);
      await db.execAsync(`PRAGMA user_version = ${migration.version};`);
    }
  });
}
