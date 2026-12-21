import type { SQLiteBindValue, SQLiteDatabase } from 'expo-sqlite';
import type { Appointment, AppointmentDetail, CreateAppointmentInput, ServiceVisit } from '../db/types.ts';
import { nextPayStatusOnCompletion } from '../domain/billing.ts';
import { generateVisitTimes } from '../domain/schedule.ts';
import { uid } from '../utils/id.ts';
import { countRemaining, listVisits } from './serviceVisits.ts';

export type AppointmentListItem = Appointment & {
  customer_name: string;
  customer_phone: string | null;
  customer_address: string | null;
};

export interface AppointmentQuery {
  dateFrom?: number;
  dateTo?: number;
  customerId?: string;
  status?: string;
  payStatus?: string;
  sort?: 'time' | 'route';
  limit?: number;
}

export interface VisitCompletion {
  visitId: string;
  payStatus: Appointment['pay_status'];
  remaining: number;
  usedCount: number;
  unchanged: boolean;
}

const LIST_SELECT = `
  SELECT a.*, c.name AS customer_name, c.phone AS customer_phone, c.address AS customer_address
  FROM appointments a JOIN customers c ON c.id = a.customer_id
`;

export async function listAppointments(db: SQLiteDatabase, query: AppointmentQuery = {}): Promise<AppointmentListItem[]> {
  const where: string[] = [];
  const params: SQLiteBindValue[] = [];
  if (query.dateFrom != null) { where.push('a.start_at >= ?'); params.push(query.dateFrom); }
  if (query.dateTo != null) { where.push('a.start_at <= ?'); params.push(query.dateTo); }
  if (query.customerId) { where.push('a.customer_id = ?'); params.push(query.customerId); }
  if (query.status) { where.push('a.status = ?'); params.push(query.status); }
  if (query.payStatus) { where.push('a.pay_status = ?'); params.push(query.payStatus); }
  const orderBy = query.sort === 'route' ? 'c.route_seq ASC, a.start_at ASC' : 'a.start_at ASC';
  const limit = query.limit != null ? ` LIMIT ${Math.max(1, Math.floor(query.limit))}` : '';
  return db.getAllAsync<AppointmentListItem>(
    `${LIST_SELECT} ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY ${orderBy}${limit}`,
    ...params,
  );
}

/** 某月内有预约的所有日期键（YYYY-MM-DD）：预约开始日 + 每次上门的计划日，用于日历打点。 */
export async function listActiveDateKeys(
  db: SQLiteDatabase,
  from: number,
  to: number,
): Promise<string[]> {
  const startKeys = await db.getAllAsync<{ d: number }>(
    'SELECT start_at AS d FROM appointments WHERE start_at BETWEEN ? AND ?',
    from,
    to,
  );
  const visitKeys = await db.getAllAsync<{ d: number }>(
    'SELECT scheduled_at AS d FROM service_visits WHERE scheduled_at BETWEEN ? AND ?',
    from,
    to,
  );
  const set = new Set<string>();
  for (const row of [...startKeys, ...visitKeys]) {
    const d = new Date(row.d);
    set.add(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
  }
  return [...set];
}

/** 某一天的预约：开始日落在当天，或多天多次中当天有上门记录的预约都要出现。 */
export async function listAppointmentsOnDate(
  db: SQLiteDatabase,
  dayStart: number,
  dayEnd: number,
  sort: 'time' | 'route' = 'time',
): Promise<AppointmentListItem[]> {
  const orderBy = sort === 'route' ? 'c.route_seq ASC, a.start_at ASC' : 'a.start_at ASC';
  return db.getAllAsync<AppointmentListItem>(
    `${LIST_SELECT}
     WHERE (a.start_at BETWEEN ? AND ?)
        OR EXISTS (SELECT 1 FROM service_visits v WHERE v.appointment_id = a.id AND v.scheduled_at BETWEEN ? AND ?)
     ORDER BY ${orderBy}`,
    dayStart,
    dayEnd,
    dayStart,
    dayEnd,
  );
}

export async function getAppointment(db: SQLiteDatabase, id: string): Promise<Appointment | null> {
  return db.getFirstAsync<Appointment>('SELECT * FROM appointments WHERE id = ?', id) ?? null;
}

export async function getAppointmentDetail(db: SQLiteDatabase, id: string): Promise<AppointmentDetail | null> {
  const row = await db.getFirstAsync<AppointmentListItem>(`${LIST_SELECT} WHERE a.id = ?`, id);
  if (!row) return null;
  const visits = await listVisits(db, id);
  return { ...row, visits };
}

/** 下单事务：预约单 + 按天生成的服务记录，一次成功或全部回滚。 */
export async function createAppointment(db: SQLiteDatabase, input: CreateAppointmentInput): Promise<string> {
  const planCount = input.mode === 'single' ? 1 : Math.max(1, input.plan_count);
  const id = input.id ?? uid();
  const ts = Date.now();
  const times = generateVisitTimes(input.start_at, planCount, input.mode);

  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `INSERT INTO appointments
        (id, customer_id, service_type_id, service_type_name, mode, start_at, end_at,
         plan_count, used_count, price_cents, status, pay_status, paid_at, paid_cents, note, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 'planned', 'not_due', NULL, NULL, ?, ?, ?)`,
      id,
      input.customer_id,
      input.service_type_id ?? null,
      input.service_type_name,
      input.mode,
      input.start_at,
      input.end_at ?? null,
      planCount,
      input.price_cents,
      input.note ?? null,
      ts,
      ts,
    );

    for (let i = 0; i < times.length; i += 1) {
      await db.runAsync(
        `INSERT INTO service_visits
          (id, appointment_id, visit_seq, scheduled_at, actual_start, duration_min, status, note, created_at, updated_at)
         VALUES (?, ?, ?, ?, NULL, NULL, 'planned', NULL, ?, ?)`,
        uid(), id, i + 1, times[i], ts, ts,
      );
    }
  });
  return id;
}

/** 完成一次上门：同事务更新服务记录、used_count、服务状态与收费状态。 */
export async function completeVisit(
  db: SQLiteDatabase,
  visitId: string,
  patch: { actualStart?: number; durationMin?: number; note?: string } = {},
): Promise<VisitCompletion> {
  let result!: VisitCompletion;
  await db.withTransactionAsync(async () => {
    const visit = await db.getFirstAsync<ServiceVisit>('SELECT * FROM service_visits WHERE id = ?', visitId);
    if (!visit) throw new Error('服务记录不存在');
    if (visit.status === 'done') {
      const appt = await getAppointment(db, visit.appointment_id);
      result = { visitId, payStatus: appt?.pay_status ?? 'not_due', remaining: await countRemaining(db, visit.appointment_id), usedCount: appt?.used_count ?? 0, unchanged: true };
      return;
    }

    const appt = await getAppointment(db, visit.appointment_id);
    if (!appt) throw new Error('预约不存在');
    const ts = Date.now();
    await db.runAsync(
      `UPDATE service_visits SET status='done', actual_start=?, duration_min=?, note=COALESCE(?, note), updated_at=? WHERE id=?`,
      patch.actualStart ?? ts,
      patch.durationMin ?? null,
      patch.note ?? null,
      ts,
      visitId,
    );

    const remaining = await countRemaining(db, visit.appointment_id);
    const usedCount = appt.used_count + 1;
    const payStatus = nextPayStatusOnCompletion({ remaining, current: appt.pay_status, cancelled: appt.status === 'cancelled' });
    const nextStatus = appt.status === 'cancelled' ? 'cancelled' : remaining === 0 ? 'done' : 'in_progress';
    await db.runAsync(
      'UPDATE appointments SET used_count=?, pay_status=?, status=?, updated_at=? WHERE id=?',
      usedCount, payStatus, nextStatus, ts, appt.id,
    );
    result = { visitId, payStatus, remaining, usedCount, unchanged: false };
  });
  return result;
}

/** 跳过某天：不计入 used_count，但会减少 remaining，最后一条处理后仍触发 due。 */
export async function skipVisit(db: SQLiteDatabase, visitId: string, note?: string): Promise<VisitCompletion> {
  let result!: VisitCompletion;
  await db.withTransactionAsync(async () => {
    const visit = await db.getFirstAsync<ServiceVisit>('SELECT * FROM service_visits WHERE id = ?', visitId);
    if (!visit) throw new Error('服务记录不存在');
    if (visit.status === 'skipped' || visit.status === 'done') {
      const appt = await getAppointment(db, visit.appointment_id);
      result = { visitId, payStatus: appt?.pay_status ?? 'not_due', remaining: await countRemaining(db, visit.appointment_id), usedCount: appt?.used_count ?? 0, unchanged: true };
      return;
    }
    const appt = await getAppointment(db, visit.appointment_id);
    if (!appt) throw new Error('预约不存在');
    const ts = Date.now();
    await db.runAsync(
      "UPDATE service_visits SET status='skipped', note=COALESCE(?, note), updated_at=? WHERE id=?",
      note ?? null, ts, visitId,
    );
    const remaining = await countRemaining(db, visit.appointment_id);
    const payStatus = nextPayStatusOnCompletion({ remaining, current: appt.pay_status, cancelled: appt.status === 'cancelled' });
    const nextStatus = appt.status === 'cancelled' ? 'cancelled' : remaining === 0 ? 'done' : 'in_progress';
    await db.runAsync(
      'UPDATE appointments SET pay_status=?, status=?, updated_at=? WHERE id=?',
      payStatus, nextStatus, ts, appt.id,
    );
    result = { visitId, payStatus, remaining, usedCount: appt.used_count, unchanged: false };
  });
  return result;
}

/** 确认收款：仅 due 状态可收，实收金额可与应收不同。 */
export async function markPaid(db: SQLiteDatabase, appointmentId: string, paidCents: number, paidAt = Date.now()): Promise<void> {
  return db.withTransactionAsync(async () => {
    const appt = await getAppointment(db, appointmentId);
    if (!appt) throw new Error('预约不存在');
    if (appt.pay_status !== 'due') throw new Error('当前状态不能收款（服务尚未全部完成或已收款）');
    await db.runAsync(
      "UPDATE appointments SET pay_status='paid', paid_cents=?, paid_at=?, updated_at=? WHERE id=?",
      paidCents, paidAt, Date.now(), appointmentId,
    );
  });
}

export async function cancelAppointment(db: SQLiteDatabase, appointmentId: string): Promise<void> {
  await db.runAsync(
    "UPDATE appointments SET status='cancelled', pay_status=CASE WHEN pay_status='paid' THEN pay_status ELSE 'not_due' END, updated_at=? WHERE id=?",
    Date.now(), appointmentId,
  );
}

export async function updateAppointmentNote(db: SQLiteDatabase, appointmentId: string, note: string): Promise<void> {
  await db.runAsync('UPDATE appointments SET note=?, updated_at=? WHERE id=?', note, Date.now(), appointmentId);
}

export async function deleteAppointment(db: SQLiteDatabase, appointmentId: string): Promise<void> {
  const appt = await getAppointment(db, appointmentId);
  if (appt?.pay_status === 'paid') throw new Error('已收款的预约不能删除');
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM service_visits WHERE appointment_id = ?', appointmentId);
    await db.runAsync('DELETE FROM appointments WHERE id = ?', appointmentId);
  });
}
