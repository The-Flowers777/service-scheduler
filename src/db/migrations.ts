import type { SQLiteDatabase } from 'expo-sqlite';
import { SCHEMA_SQL } from './schema.ts';

export const SCHEMA_VERSION = 3;

export interface Migration {
  version: number;
  name: string;
  sql?: string;
  run?: (db: SQLiteDatabase) => Promise<void>;
}

async function hasColumn(db: SQLiteDatabase, table: string, column: string): Promise<boolean> {
  const columns = await db.getAllAsync<{ name: string }>(`PRAGMA table_info(${table});`);
  return columns.some((col) => col.name === column);
}

/** 版本化迁移：只向前、事务内执行；后续变更追加新版本即可。 */
export const MIGRATIONS: Migration[] = [
  { version: 1, name: 'initial', sql: SCHEMA_SQL },
  {
    version: 2,
    name: 'drop_route_seq',
    run: async (db) => {
      // 旧版本数据库可能含路线序号列与索引；新库直接由 v1 schema 建表，无需变更。
      if (await hasColumn(db, 'customers', 'route_seq')) {
        await db.execAsync('DROP INDEX IF EXISTS idx_customers_route;');
        await db.execAsync('ALTER TABLE customers DROP COLUMN route_seq;');
      }
    },
  },
  {
    version: 3,
    name: 'soft_delete',
    run: async (db) => {
      // 软删除与 7 天回收站：新库由 v1 schema 建表，旧库按需补列与索引。
      if (!(await hasColumn(db, 'appointments', 'deleted_at'))) {
        await db.execAsync('ALTER TABLE appointments ADD COLUMN deleted_at INTEGER;');
      }
      if (!(await hasColumn(db, 'service_visits', 'deleted_at'))) {
        await db.execAsync('ALTER TABLE service_visits ADD COLUMN deleted_at INTEGER;');
      }
      await db.execAsync('CREATE INDEX IF NOT EXISTS idx_appt_deleted ON appointments(deleted_at);');
      await db.execAsync('CREATE INDEX IF NOT EXISTS idx_visit_deleted ON service_visits(deleted_at);');
    },
  },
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
      if (migration.run) await migration.run(db);
      else if (migration.sql) await db.execAsync(migration.sql);
      await db.execAsync(`PRAGMA user_version = ${migration.version};`);
    }
  });
}
