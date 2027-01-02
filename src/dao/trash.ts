import type { SQLiteDatabase } from 'expo-sqlite';
import { TRASH_RETENTION_MS } from '../domain/trash.ts';

export interface TrashItem {
  id: string;
  customer_name: string;
  service_type_name: string;
  start_at: number;
  plan_count: number;
  pay_status: string;
  deleted_at: number;
}

/** 列出 7 天内软删除的整笔预约（按删除时间倒序）。 */
export async function listTrashItems(db: SQLiteDatabase, now: number = Date.now()): Promise<TrashItem[]> {
  return db.getAllAsync<TrashItem>(
    `SELECT a.id, c.name AS customer_name, a.service_type_name, a.start_at,
            a.plan_count, a.pay_status, a.deleted_at
     FROM appointments a JOIN customers c ON c.id = a.customer_id
     WHERE a.deleted_at IS NOT NULL AND a.deleted_at >= ?
     ORDER BY a.deleted_at DESC`,
    now - TRASH_RETENTION_MS,
  );
}

/** 恢复一笔软删除预约及其上门记录；超过 7 天拒绝恢复。 */
export async function restoreAppointment(db: SQLiteDatabase, appointmentId: string, now: number = Date.now()): Promise<void> {
  await db.withTransactionAsync(async () => {
    const row = await db.getFirstAsync<{ deleted_at: number | null }>(
      'SELECT deleted_at FROM appointments WHERE id = ?',
      appointmentId,
    );
    if (!row || row.deleted_at == null) throw new Error('该预约不在回收站中');
    if (now - row.deleted_at > TRASH_RETENTION_MS) throw new Error('已超过 7 天保留期，无法恢复');
    await db.runAsync('UPDATE appointments SET deleted_at = NULL, updated_at = ? WHERE id = ?', now, appointmentId);
    await db.runAsync(
      'UPDATE service_visits SET deleted_at = NULL, updated_at = ? WHERE appointment_id = ? AND deleted_at IS NOT NULL',
      now, appointmentId,
    );
  });
}

/** 物理清理超过 7 天的软删除记录，返回清理的预约数。 */
export async function purgeExpiredTrash(db: SQLiteDatabase, now: number = Date.now()): Promise<number> {
  const cutoff = now - TRASH_RETENTION_MS;
  let removed = 0;
  await db.withTransactionAsync(async () => {
    const expired = await db.getAllAsync<{ id: string }>(
      'SELECT id FROM appointments WHERE deleted_at IS NOT NULL AND deleted_at < ?',
      cutoff,
    );
    for (const { id } of expired) {
      await db.runAsync('DELETE FROM service_visits WHERE appointment_id = ? AND deleted_at IS NOT NULL', id);
      await db.runAsync('DELETE FROM appointments WHERE id = ? AND deleted_at IS NOT NULL', id);
      removed += 1;
    }
  });
  return removed;
}

/** 立即清空回收站（含未过期项）；传 onlyId 时仅彻底删除该笔，返回删除的预约数。 */
export async function emptyTrash(db: SQLiteDatabase, onlyId?: string): Promise<number> {
  let removed = 0;
  await db.withTransactionAsync(async () => {
    const all = await db.getAllAsync<{ id: string }>(
      onlyId
        ? 'SELECT id FROM appointments WHERE deleted_at IS NOT NULL AND id = ?'
        : 'SELECT id FROM appointments WHERE deleted_at IS NOT NULL',
      ...(onlyId ? [onlyId] : []),
    );
    for (const { id } of all) {
      await db.runAsync('DELETE FROM service_visits WHERE appointment_id = ? AND deleted_at IS NOT NULL', id);
      await db.runAsync('DELETE FROM appointments WHERE id = ? AND deleted_at IS NOT NULL', id);
      removed += 1;
    }
  });
  return removed;
}
