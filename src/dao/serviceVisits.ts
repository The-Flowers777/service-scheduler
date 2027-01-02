import type { SQLiteDatabase } from 'expo-sqlite';
import type { ServiceVisit, VisitStatus } from '../db/types.ts';

export async function listVisits(db: SQLiteDatabase, appointmentId: string): Promise<ServiceVisit[]> {
  return db.getAllAsync<ServiceVisit>(
    'SELECT * FROM service_visits WHERE appointment_id = ? AND deleted_at IS NULL ORDER BY visit_seq ASC',
    appointmentId,
  );
}

/** 某天全部上门记录，用于列表快速定位当天对应的单次服务（避免逐条查询）。 */
export async function listVisitsInRange(db: SQLiteDatabase, from: number, to: number): Promise<ServiceVisit[]> {
  return db.getAllAsync<ServiceVisit>(
    'SELECT * FROM service_visits WHERE scheduled_at BETWEEN ? AND ? AND deleted_at IS NULL ORDER BY appointment_id, visit_seq ASC',
    from,
    to,
  );
}

export async function getVisit(db: SQLiteDatabase, id: string): Promise<ServiceVisit | null> {
  return db.getFirstAsync<ServiceVisit>('SELECT * FROM service_visits WHERE id = ? AND deleted_at IS NULL', id) ?? null;
}

/** 尚未处理（未done、未skipped）的服务记录数，是收费状态机的唯一判断依据。 */
export async function countRemaining(db: SQLiteDatabase, appointmentId: string): Promise<number> {
  const row = await db.getFirstAsync<{ n: number }>(
    "SELECT COUNT(*) AS n FROM service_visits WHERE appointment_id = ? AND deleted_at IS NULL AND status NOT IN ('done','skipped')",
    appointmentId,
  );
  return row?.n ?? 0;
}

export async function rescheduleVisit(db: SQLiteDatabase, id: string, scheduledAt: number): Promise<void> {
  await db.runAsync('UPDATE service_visits SET scheduled_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL', scheduledAt, Date.now(), id);
}

export async function updateVisitNote(db: SQLiteDatabase, id: string, note: string): Promise<void> {
  await db.runAsync('UPDATE service_visits SET note = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL', note, Date.now(), id);
}

export async function setVisitStatus(db: SQLiteDatabase, id: string, status: VisitStatus): Promise<void> {
  await db.runAsync('UPDATE service_visits SET status = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL', status, Date.now(), id);
}

export interface UpcomingVisit extends ServiceVisit {
  customer_name: string;
  service_type_name: string;
}

/** 未来待上门记录（含客户与服务名称），供本地提醒调度使用。 */
export async function listUpcomingPlannedVisits(
  db: SQLiteDatabase,
  from: number,
  to: number,
): Promise<UpcomingVisit[]> {
  return db.getAllAsync<UpcomingVisit>(
    `SELECT v.*, c.name AS customer_name, a.service_type_name
     FROM service_visits v
     JOIN appointments a ON a.id = v.appointment_id
     JOIN customers c ON c.id = a.customer_id
     WHERE v.deleted_at IS NULL AND a.deleted_at IS NULL
       AND v.status = 'planned' AND a.status <> 'cancelled'
       AND v.scheduled_at BETWEEN ? AND ?
     ORDER BY v.scheduled_at ASC`,
    from,
    to,
  );
}
