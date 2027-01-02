import type { SQLiteBindValue, SQLiteDatabase } from 'expo-sqlite';
import type { Appointment, AppointmentDetail, AppointmentMode, CreateAppointmentInput, Customer, ServiceVisit } from '../db/types.ts';
import { reconcileAfterDeleteOne, reconcileVisitPlan } from '../domain/appointmentEdit.ts';
import { nextPayStatusOnCompletion } from '../domain/billing.ts';
import { mergeCalendarMarks, type CalendarMarkEntry, type DayMarkTone } from '../domain/calendarMarks.ts';
import { CONFLICT_WINDOW_MS, findVisitConflicts, formatVisitConflicts, type ConflictMode, type ExistingVisitSlot, type VisitConflict } from '../domain/conflict.ts';
import { generateVisitTimes } from '../domain/schedule.ts';
import { dateKey } from '../utils/date.ts';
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
  limit?: number;
}

export interface VisitCompletion {
  visitId: string;
  payStatus: Appointment['pay_status'];
  remaining: number;
  usedCount: number;
  unchanged: boolean;
}

export class AppointmentConflictError extends Error {
  readonly conflicts: VisitConflict[];
  constructor(conflicts: VisitConflict[]) {
    super(`预约时段冲突：${formatVisitConflicts(conflicts)}`);
    this.name = 'AppointmentConflictError';
    this.conflicts = conflicts;
  }
}

export interface ConflictCheckOptions {
  conflictMode?: ConflictMode;
}

/** 查询候选时间窗口内已有的上门记录（排除已取消预约与自身预约）。 */
async function queryExistingSlots(
  db: SQLiteDatabase,
  times: number[],
  excludeAppointmentId?: string,
): Promise<ExistingVisitSlot[]> {
  if (times.length === 0) return [];
  const from = Math.min(...times) - CONFLICT_WINDOW_MS;
  const to = Math.max(...times) + CONFLICT_WINDOW_MS;
  const exclude = excludeAppointmentId ?? null;
  return db.getAllAsync<ExistingVisitSlot>(
    `SELECT v.id AS visit_id, v.appointment_id, v.scheduled_at, v.status,
            c.name AS customer_name, a.service_type_name
     FROM service_visits v
     JOIN appointments a ON a.id = v.appointment_id
     JOIN customers c ON c.id = a.customer_id
     WHERE v.scheduled_at BETWEEN ? AND ?
       AND v.deleted_at IS NULL AND a.deleted_at IS NULL
       AND a.status <> 'cancelled'
       AND (? IS NULL OR v.appointment_id <> ?)
     ORDER BY v.scheduled_at ASC`,
    from, to, exclude, exclude,
  );
}

/** 撞单预检：返回 ±30 分钟窗口内冲突；供 UI 在写入前做提示或拦截。 */
export async function checkAppointmentConflicts(
  db: SQLiteDatabase,
  times: number[],
  excludeAppointmentId?: string,
): Promise<VisitConflict[]> {
  return findVisitConflicts(times, await queryExistingSlots(db, times, excludeAppointmentId));
}

async function assertNoConflict(
  db: SQLiteDatabase,
  times: number[],
  options: ConflictCheckOptions,
  excludeAppointmentId?: string,
): Promise<void> {
  if (options.conflictMode === 'warn') return;
  const conflicts = await checkAppointmentConflicts(db, times, excludeAppointmentId);
  if (conflicts.length > 0) throw new AppointmentConflictError(conflicts);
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
  const orderBy = 'a.start_at ASC';
  const limit = query.limit != null ? ` LIMIT ${Math.max(1, Math.floor(query.limit))}` : '';
  const conditions = ['a.deleted_at IS NULL', ...where];
  return db.getAllAsync<AppointmentListItem>(
    `${LIST_SELECT} WHERE ${conditions.join(' AND ')} ORDER BY ${orderBy}${limit}`,
    ...params,
  );
}

/** 全部完成待收款的预约清单（按首次上门日升序），用于待收款聚合与统计明细。 */
export async function listDueAppointments(db: SQLiteDatabase): Promise<AppointmentListItem[]> {
  return db.getAllAsync<AppointmentListItem>(
    `${LIST_SELECT} WHERE a.deleted_at IS NULL AND a.pay_status = 'due' AND a.status <> 'cancelled' ORDER BY a.start_at ASC`,
  );
}

/** 某月内有预约的所有日期键（YYYY-MM-DD）：预约开始日 + 每次上门的计划日，用于日历打点。 */
export async function listActiveDateKeys(
  db: SQLiteDatabase,
  from: number,
  to: number,
): Promise<string[]> {
  const startKeys = await db.getAllAsync<{ d: number }>(
    'SELECT start_at AS d FROM appointments WHERE start_at BETWEEN ? AND ? AND deleted_at IS NULL',
    from,
    to,
  );
  const visitKeys = await db.getAllAsync<{ d: number }>(
    'SELECT scheduled_at AS d FROM service_visits WHERE scheduled_at BETWEEN ? AND ? AND deleted_at IS NULL',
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

/** 某月每日打点状态（待收款 / 待服务 / 已完成），合并预约开始日与每次上门日。 */
export async function listCalendarMarks(
  db: SQLiteDatabase,
  from: number,
  to: number,
): Promise<Record<string, DayMarkTone>> {
  const [starts, visitRows] = await Promise.all([
    db.getAllAsync<{ start_at: number; status: string; pay_status: string }>(
      'SELECT start_at, status, pay_status FROM appointments WHERE start_at BETWEEN ? AND ? AND deleted_at IS NULL',
      from, to,
    ),
    db.getAllAsync<{ d: number; visit_status: string; status: string; pay_status: string }>(
      `SELECT v.scheduled_at AS d, v.status AS visit_status, a.status, a.pay_status
       FROM service_visits v JOIN appointments a ON a.id = v.appointment_id
       WHERE v.scheduled_at BETWEEN ? AND ? AND v.deleted_at IS NULL AND a.deleted_at IS NULL`,
      from, to,
    ),
  ]);
  const entries: CalendarMarkEntry[] = [
    ...starts.map((r) => ({ dateKey: dateKey(r.start_at), status: r.status, payStatus: r.pay_status })),
    ...visitRows.map((r) => ({ dateKey: dateKey(r.d), status: r.status, payStatus: r.pay_status, visitStatus: r.visit_status })),
  ];
  return mergeCalendarMarks(entries);
}

/** 某一天的预约：开始日落在当天，或多天多次中当天有上门记录的预约都要出现。 */
export async function listAppointmentsOnDate(
  db: SQLiteDatabase,
  dayStart: number,
  dayEnd: number,
): Promise<AppointmentListItem[]> {
  const orderBy = 'a.start_at ASC';
  return db.getAllAsync<AppointmentListItem>(
    `${LIST_SELECT}
     WHERE a.deleted_at IS NULL
       AND ((a.start_at BETWEEN ? AND ?)
        OR EXISTS (SELECT 1 FROM service_visits v WHERE v.appointment_id = a.id AND v.deleted_at IS NULL AND v.scheduled_at BETWEEN ? AND ?))
     ORDER BY ${orderBy}`,
    dayStart,
    dayEnd,
    dayStart,
    dayEnd,
  );
}

export async function getAppointment(db: SQLiteDatabase, id: string): Promise<Appointment | null> {
  return db.getFirstAsync<Appointment>('SELECT * FROM appointments WHERE id = ? AND deleted_at IS NULL', id) ?? null;
}

export async function getAppointmentDetail(db: SQLiteDatabase, id: string): Promise<AppointmentDetail | null> {
  const row = await db.getFirstAsync<AppointmentListItem>(`${LIST_SELECT} WHERE a.deleted_at IS NULL AND a.id = ?`, id);
  if (!row) return null;
  const visits = await listVisits(db, id);
  return { ...row, visits };
}

/** 下单事务：预约单 + 按天生成的服务记录，一次成功或全部回滚；默认严格拦截撞单。 */
export async function createAppointment(
  db: SQLiteDatabase,
  input: CreateAppointmentInput,
  options: ConflictCheckOptions = {},
): Promise<string> {
  const planCount = input.mode === 'single' ? 1 : Math.max(1, input.plan_count);
  const id = input.id ?? uid();
  const ts = Date.now();
  const times = generateVisitTimes(input.start_at, planCount, input.mode);

  await db.withTransactionAsync(async () => {
    await assertNoConflict(db, times, options);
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
    const visit = await db.getFirstAsync<ServiceVisit>('SELECT * FROM service_visits WHERE id = ? AND deleted_at IS NULL', visitId);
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
      `UPDATE service_visits SET status='done', actual_start=?, duration_min=?, note=COALESCE(?, note), updated_at=? WHERE id=? AND deleted_at IS NULL`,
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
      'UPDATE appointments SET used_count=?, pay_status=?, status=?, updated_at=? WHERE id=? AND deleted_at IS NULL',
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
    const visit = await db.getFirstAsync<ServiceVisit>('SELECT * FROM service_visits WHERE id = ? AND deleted_at IS NULL', visitId);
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
      "UPDATE service_visits SET status='skipped', note=COALESCE(?, note), updated_at=? WHERE id=? AND deleted_at IS NULL",
      note ?? null, ts, visitId,
    );
    const remaining = await countRemaining(db, visit.appointment_id);
    const payStatus = nextPayStatusOnCompletion({ remaining, current: appt.pay_status, cancelled: appt.status === 'cancelled' });
    const nextStatus = appt.status === 'cancelled' ? 'cancelled' : remaining === 0 ? 'done' : 'in_progress';
    await db.runAsync(
      'UPDATE appointments SET pay_status=?, status=?, updated_at=? WHERE id=? AND deleted_at IS NULL',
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
      "UPDATE appointments SET pay_status='paid', paid_cents=?, paid_at=?, updated_at=? WHERE id=? AND deleted_at IS NULL",
      paidCents, paidAt, Date.now(), appointmentId,
    );
  });
}

export async function cancelAppointment(db: SQLiteDatabase, appointmentId: string): Promise<void> {
  await db.runAsync(
    "UPDATE appointments SET status='cancelled', pay_status=CASE WHEN pay_status='paid' THEN pay_status ELSE 'not_due' END, updated_at=? WHERE id=? AND deleted_at IS NULL",
    Date.now(), appointmentId,
  );
}

export async function updateAppointmentNote(db: SQLiteDatabase, appointmentId: string, note: string): Promise<void> {
  await db.runAsync('UPDATE appointments SET note=?, updated_at=? WHERE id=? AND deleted_at IS NULL', note, Date.now(), appointmentId);
}

/** 软删除整笔预约及其所有上门记录；已进入 7 天回收站，可恢复。已收款仍禁止删除。 */
export async function deleteAppointment(db: SQLiteDatabase, appointmentId: string, now: number = Date.now()): Promise<void> {
  await db.withTransactionAsync(async () => {
    const appt = await getAppointment(db, appointmentId);
    if (!appt) throw new Error('预约不存在');
    if (appt.pay_status === 'paid') throw new Error('已收款的预约不能删除');
    await db.runAsync('UPDATE appointments SET deleted_at=?, updated_at=? WHERE id=? AND deleted_at IS NULL', now, now, appointmentId);
    await db.runAsync('UPDATE service_visits SET deleted_at=?, updated_at=? WHERE appointment_id=? AND deleted_at IS NULL', now, now, appointmentId);
  });
}

export interface UpdateAppointmentPatch {
  customerName?: string;
  customerPhone?: string | null;
  customerAddress?: string | null;
  serviceTypeId?: string | null;
  serviceTypeName?: string;
  startAt?: number;
  mode?: AppointmentMode;
  planCount?: number;
  priceCents?: number;
  note?: string | null;
}

/** 修改预约：客户信息、服务类型、日期/次数与备注；已收款仅允许改联系方式/地址/备注；待服务时段做撞单校验。 */
export async function updateAppointment(
  db: SQLiteDatabase,
  appointmentId: string,
  patch: UpdateAppointmentPatch,
  options: ConflictCheckOptions = {},
): Promise<void> {
  await db.withTransactionAsync(async () => {
    const appt = await getAppointment(db, appointmentId);
    if (!appt) throw new Error('预约不存在');
    const visits = await listVisits(db, appointmentId);
    const ts = Date.now();
    const paid = appt.pay_status === 'paid';
    const structural = patch.startAt != null || patch.mode != null || patch.planCount != null;
    const serviceOrPrice = patch.serviceTypeId !== undefined || patch.serviceTypeName !== undefined || patch.priceCents != null;
    if (paid && (structural || serviceOrPrice)) throw new Error('已收款的预约不能修改日期、次数、服务或价格');

    const customer = await db.getFirstAsync<Customer>('SELECT * FROM customers WHERE id = ?', appt.customer_id);
    if (customer) {
      await db.runAsync(
        'UPDATE customers SET name=?, phone=?, address=?, updated_at=? WHERE id=?',
        patch.customerName?.trim() || customer.name,
        patch.customerPhone !== undefined ? (patch.customerPhone?.trim() || null) : customer.phone,
        patch.customerAddress !== undefined ? (patch.customerAddress?.trim() || null) : customer.address,
        ts, appt.customer_id,
      );
    }

    let startAt = appt.start_at;
    let mode = appt.mode;
    let planCount = appt.plan_count;
    let usedCount = appt.used_count;
    let endAt = appt.end_at;
    let status = appt.status;
    let payStatus = appt.pay_status;

    if (structural) {
      startAt = patch.startAt ?? (visits[0]?.scheduled_at ?? appt.start_at);
      mode = patch.mode ?? appt.mode;
      planCount = mode === 'single' ? 1 : Math.max(2, Math.min(14, patch.planCount ?? appt.plan_count));
      const plan = reconcileVisitPlan({
        existing: visits, mode, planCount, startAt,
        paid: false, cancelled: appt.status === 'cancelled',
      });
      // 仅校验待服务时段；已完成/已跳过的历史时间保持原样，不参与撞单判定。
      const byId = new Map(visits.map((v) => [v.id, v]));
      const candidateTimes = [
        ...plan.keep.filter((v) => byId.get(v.id)?.status === 'planned').map((v) => v.scheduled_at),
        ...plan.add.map((v) => v.scheduled_at),
      ];
      await assertNoConflict(db, candidateTimes, options, appointmentId);
      for (const v of plan.keep) {
        await db.runAsync(
          'UPDATE service_visits SET visit_seq=?, scheduled_at=?, updated_at=? WHERE id=? AND deleted_at IS NULL',
          v.visit_seq, v.scheduled_at, ts, v.id,
        );
      }
      for (const vid of plan.deleteIds) {
        await db.runAsync('UPDATE service_visits SET deleted_at=?, updated_at=? WHERE id=? AND deleted_at IS NULL', ts, ts, vid);
      }
      for (const v of plan.add) {
        await db.runAsync(
          `INSERT INTO service_visits
            (id, appointment_id, visit_seq, scheduled_at, actual_start, duration_min, status, note, created_at, updated_at)
           VALUES (?, ?, ?, ?, NULL, NULL, 'planned', NULL, ?, ?)`,
          uid(), appointmentId, v.visit_seq, v.scheduled_at, ts, ts,
        );
      }
      planCount = plan.planCount;
      usedCount = plan.usedCount;
      startAt = plan.startAt;
      endAt = plan.endAt;
      status = plan.status;
      payStatus = plan.payStatus;
    }

    await db.runAsync(
      `UPDATE appointments SET
        service_type_id=?, service_type_name=?, mode=?, start_at=?, end_at=?,
        plan_count=?, used_count=?, price_cents=?, status=?, pay_status=?, note=?, updated_at=?
       WHERE id=? AND deleted_at IS NULL`,
      patch.serviceTypeId !== undefined ? patch.serviceTypeId : appt.service_type_id,
      patch.serviceTypeName ?? appt.service_type_name,
      mode, startAt, endAt, planCount, usedCount,
      patch.priceCents ?? appt.price_cents,
      status, payStatus,
      patch.note !== undefined ? (patch.note?.trim() || null) : appt.note,
      ts, appointmentId,
    );
  });
}

/** 多天多次中仅删除一次上门：联动重排次数/收费状态；若删完则整单删除。 */
export async function deleteVisitOnly(db: SQLiteDatabase, visitId: string): Promise<{ appointmentId: string; remainingVisits: number }> {
  let result!: { appointmentId: string; remainingVisits: number };
  await db.withTransactionAsync(async () => {
    const visit = await db.getFirstAsync<ServiceVisit>('SELECT * FROM service_visits WHERE id = ? AND deleted_at IS NULL', visitId);
    if (!visit) throw new Error('服务记录不存在');
    const appt = await getAppointment(db, visit.appointment_id);
    if (!appt) throw new Error('预约不存在');
    if (appt.pay_status === 'paid') throw new Error('已收款的预约不能删除上门记录');
    const visits = await listVisits(db, appt.id);
    const derived = reconcileAfterDeleteOne({
      existing: visits, deleteVisitId: visitId, cancelled: appt.status === 'cancelled',
    });
    const ts = Date.now();
    await db.runAsync('UPDATE service_visits SET deleted_at=?, updated_at=? WHERE id=? AND deleted_at IS NULL', ts, ts, visitId);
    if (derived.remainingVisits === 0) {
      await db.runAsync('UPDATE appointments SET deleted_at=?, updated_at=? WHERE id=? AND deleted_at IS NULL', ts, ts, appt.id);
    } else {
      const rest = visits.filter((v) => v.id !== visitId).sort((a, b) => a.visit_seq - b.visit_seq);
      for (let i = 0; i < rest.length; i += 1) {
        await db.runAsync('UPDATE service_visits SET visit_seq=?, updated_at=? WHERE id=? AND deleted_at IS NULL', i + 1, ts, rest[i].id);
      }
      await db.runAsync(
        `UPDATE appointments SET mode=?, start_at=?, end_at=?, plan_count=?, used_count=?, status=?, pay_status=?, updated_at=? WHERE id=? AND deleted_at IS NULL`,
        derived.mode, derived.startAt, derived.endAt, derived.planCount, derived.usedCount,
        derived.status, derived.payStatus, ts, appt.id,
      );
    }
    result = { appointmentId: appt.id, remainingVisits: derived.remainingVisits };
  });
  return result;
}
