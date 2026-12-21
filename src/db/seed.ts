import type { SQLiteDatabase } from 'expo-sqlite';
import { uid } from '../utils/id.ts';

const DEFAULT_TYPES = [
  { name: '输液', price: 15000, duration: 60 },
  { name: '换药', price: 8000, duration: 30 },
  { name: '护理', price: 12000, duration: 60 },
];

/** 首次安装预置常用服务类型；用户可随时改名改价，不写入客户数据。 */
export async function ensureSeedData(db: SQLiteDatabase): Promise<void> {
  const row = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM service_types');
  if ((row?.n ?? 0) === 0) {
    const ts = Date.now();
    for (let i = 0; i < DEFAULT_TYPES.length; i += 1) {
      const item = DEFAULT_TYPES[i];
      await db.runAsync(
        'INSERT INTO service_types (id, name, default_price_cents, default_duration_min, color, sort_order, active, created_at, updated_at) VALUES (?, ?, ?, ?, NULL, ?, 1, ?, ?)',
        uid(), item.name, item.price, item.duration, i, ts, ts,
      );
    }
    return;
  }

  // 升级迁移：旧版预置「换药/理疗/居家护理」，改名为「输液/换药/护理」。
  // 只改名并更新默认价，不删除行，避免破坏历史预约对 service_type_id 的外键引用。
  const hasInfusion = await db.getFirstAsync<{ n: number }>("SELECT COUNT(*) AS n FROM service_types WHERE name = '输液'");
  const legacy = await db.getFirstAsync<{ n: number }>("SELECT COUNT(*) AS n FROM service_types WHERE name IN ('理疗', '居家护理')");
  if ((hasInfusion?.n ?? 0) === 0 && (legacy?.n ?? 0) > 0) {
    const ts = Date.now();
    await db.runAsync("UPDATE service_types SET name = ?, default_price_cents = ?, default_duration_min = ?, updated_at = ? WHERE name = '理疗'", '输液', 15000, 60, ts);
    await db.runAsync("UPDATE service_types SET name = ?, default_price_cents = ?, default_duration_min = ?, updated_at = ? WHERE name = '居家护理'", '护理', 12000, 60, ts);
  }
}
