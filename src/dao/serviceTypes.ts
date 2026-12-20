import type { SQLiteDatabase } from 'expo-sqlite';
import type { ServiceType } from '../db/types.ts';
import { uid } from '../utils/id.ts';

export async function listServiceTypes(db: SQLiteDatabase, includeInactive = false): Promise<ServiceType[]> {
  return db.getAllAsync<ServiceType>(
    `SELECT * FROM service_types ${includeInactive ? '' : 'WHERE active = 1'} ORDER BY sort_order ASC, name ASC`,
  );
}

export async function getServiceType(db: SQLiteDatabase, id: string): Promise<ServiceType | null> {
  return db.getFirstAsync<ServiceType>('SELECT * FROM service_types WHERE id = ?', id) ?? null;
}

export async function createServiceType(
  db: SQLiteDatabase,
  input: { name: string; default_price_cents: number; default_duration_min?: number | null; color?: string | null; sort_order?: number },
): Promise<string> {
  const id = uid();
  const ts = Date.now();
  await db.runAsync(
    'INSERT INTO service_types (id, name, default_price_cents, default_duration_min, color, sort_order, active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)',
    id,
    input.name,
    input.default_price_cents,
    input.default_duration_min ?? null,
    input.color ?? null,
    input.sort_order ?? 0,
    ts,
    ts,
  );
  return id;
}

export async function updateServiceType(
  db: SQLiteDatabase,
  id: string,
  patch: Partial<Pick<ServiceType, 'name' | 'default_price_cents' | 'default_duration_min' | 'color' | 'sort_order' | 'active'>>,
): Promise<void> {
  const current = await getServiceType(db, id);
  if (!current) throw new Error('服务类型不存在');
  await db.runAsync(
    'UPDATE service_types SET name=?, default_price_cents=?, default_duration_min=?, color=?, sort_order=?, active=?, updated_at=? WHERE id=?',
    patch.name ?? current.name,
    patch.default_price_cents ?? current.default_price_cents,
    patch.default_duration_min !== undefined ? patch.default_duration_min : current.default_duration_min,
    patch.color !== undefined ? patch.color : current.color,
    patch.sort_order ?? current.sort_order,
    patch.active ?? current.active,
    Date.now(),
    id,
  );
}

export async function deleteServiceType(db: SQLiteDatabase, id: string): Promise<void> {
  const used = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM appointments WHERE service_type_id = ?', id);
  if ((used?.n ?? 0) > 0) throw new Error('该服务类型已被预约使用，建议停用而不是删除');
  await db.runAsync('DELETE FROM service_types WHERE id = ?', id);
}
