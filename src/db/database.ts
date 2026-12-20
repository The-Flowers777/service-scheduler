import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';
import { runMigrations } from './migrations.ts';

let dbPromise: Promise<SQLiteDatabase> | null = null;

/** 全局单例连接：打开 WAL + 外键，并确保迁移完成。 */
export async function getDatabase(): Promise<SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = (async () => {
      const db = await openDatabaseAsync('service_scheduler.db');
      await db.execAsync('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;');
      await runMigrations(db);
      return db;
    })();
  }
  return dbPromise;
}
