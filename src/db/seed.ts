import type { SQLiteDatabase } from 'expo-sqlite';
import { uid } from '../utils/id.ts';

const DEFAULT_TYPES = [
  { name: '换药', price: 8000, duration: 30 },
  { name: '理疗', price: 12000, duration: 60 },
  { name: '居家护理', price: 10000, duration: 60 },
];

/** 首次安装预置常用服务类型；用户可随时改名改价，不写入客户数据。 */
export async function ensureSeedData(db: SQLiteDatabase): Promise<void> {
  const row = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM service_types');
  if ((row?.n ?? 0) > 0) return;
  const ts = Date.now();
  for (let i = 0; i < DEFAULT_TYPES.length; i += 1) {
    const item = DEFAULT_TYPES[i];
    await db.runAsync(
      'INSERT INTO service_types (id, name, default_price_cents, default_duration_min, color, sort_order, active, created_at, updated_at) VALUES (?, ?, ?, ?, NULL, ?, 1, ?, ?)',
      uid(), item.name, item.price, item.duration, i, ts, ts,
    );
  }
}
