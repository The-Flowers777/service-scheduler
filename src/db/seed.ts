import type { SQLiteDatabase } from 'expo-sqlite';
import { uid } from '../utils/id.ts';

/** 默认服务类型：仅输液、换药两项；默认价 15 元（可自行维护改价）。 */
export const DEFAULT_TYPES = [
  { name: '输液', price: 1500, duration: 60 },
  { name: '换药', price: 1500, duration: 30 },
];

export const DEFAULT_PRICE_CENTS = 1500;

/** 首次安装预置两项常用服务；用户可随时改名改价，不写入客户数据。 */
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

  // 升级迁移：旧版预置过「理疗/居家护理/护理」等类型。
  // 规则：把旧别名「理疗」→「输液」、「居家护理」→「护理」，但不删除任何行（保历史外键）。
  // 非默认项（用户自建或已改名）一律不动；多余的历史类型由用户在设置页自行停用/维护。
  const legacyMap: [string, string][] = [['理疗', '输液'], ['居家护理', '护理']];
  for (const [from, to] of legacyMap) {
    const existing = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM service_types WHERE name = ?', to);
    const legacy = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM service_types WHERE name = ?', from);
    if ((existing?.n ?? 0) === 0 && (legacy?.n ?? 0) > 0) {
      await db.runAsync('UPDATE service_types SET name = ?, updated_at = ? WHERE name = ?', to, Date.now(), from);
    }
  }
}
