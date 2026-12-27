import type { SQLiteDatabase } from 'expo-sqlite';
import type { ServiceVisit, VisitStatus } from '../db/types.ts';

export async function listVisits(db: SQLiteDatabase, appointmentId: string): Promise<ServiceVisit[]> {
  return db.getAllAsync<ServiceVisit>(
    'SELECT * FROM service_visits WHERE appointment_id = ? ORDER BY visit_seq ASC',
    appointmentId,
  );
}

/** 某天全部上门记录，用于列表快速定位当天对应的单次服务（避免逐条查询）。 */
export async function listVisitsInRange(db: SQLiteDatabase, from: number, to: number): Promise<ServiceVisit[]> {
  return db.getAllAsync<ServiceVisit>(
    'SELECT * FROM service_visits WHERE scheduled_at BETWEEN ? AND ? ORDER BY appointment_id, visit_seq ASC',
    from,
    to,
  );
}

export async function getVisit(db: SQLiteDatabase, id: string): Promise<ServiceVisit | null> {
  return db.getFirstAsync<ServiceVisit>('SELECT * FROM service_visits WHERE id = ?', id) ?? null;
}

/** 尚未处理（未done、未skipped）的服务记录数，是收费状态机的唯一判断依据。 */
export async function countRemaining(db: SQLiteDatabase, appointmentId: string): Promise<number> {
  const row = await db.getFirstAsync<{ n: number }>(
    "SELECT COUNT(*) AS n FROM service_visits WHERE appointment_id = ? AND status NOT IN ('done','skipped')",
    appointmentId,
  );
  return row?.n ?? 0;
}

export async function rescheduleVisit(db: SQLiteDatabase, id: string, scheduledAt: number): Promise<void> {
  await db.runAsync('UPDATE service_visits SET scheduled_at = ?, updated_at = ? WHERE id = ?', scheduledAt, Date.now(), id);
}

export async function updateVisitNote(db: SQLiteDatabase, id: string, note: string): Promise<void> {
  await db.runAsync('UPDATE service_visits SET note = ?, updated_at = ? WHERE id = ?', note, Date.now(), id);
}

export async function setVisitStatus(db: SQLiteDatabase, id: string, status: VisitStatus): Promise<void> {
  await db.runAsync('UPDATE service_visits SET status = ?, updated_at = ? WHERE id = ?', status, Date.now(), id);
}
