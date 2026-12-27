import type { AppointmentMode, AppointmentStatus, PayStatus, VisitStatus } from '../db/types.ts';
import { generateVisitTimes } from './schedule.ts';

export interface ExistingVisitLite {
  id: string;
  visit_seq: number;
  scheduled_at: number;
  status: VisitStatus;
  actual_start?: number | null;
  duration_min?: number | null;
  note?: string | null;
}

export interface KeptVisit {
  id: string;
  visit_seq: number;
  scheduled_at: number;
}

export interface ReconcilePlanResult {
  keep: KeptVisit[];
  deleteIds: string[];
  add: { visit_seq: number; scheduled_at: number }[];
  planCount: number;
  usedCount: number;
  remaining: number;
  startAt: number;
  endAt: number | null;
  payStatus: PayStatus;
  status: AppointmentStatus;
}

function deriveState(
  visits: { status: VisitStatus; scheduled_at: number }[],
  paid: boolean,
  cancelled: boolean,
): { usedCount: number; skippedCount: number; remaining: number; payStatus: PayStatus; status: AppointmentStatus; startAt: number; endAt: number | null } {
  const usedCount = visits.filter((v) => v.status === 'done').length;
  const skippedCount = visits.filter((v) => v.status === 'skipped').length;
  const remaining = visits.filter((v) => v.status === 'planned').length;
  const times = visits.map((v) => v.scheduled_at);
  const startAt = times.length ? Math.min(...times) : 0;
  const endAt = times.length > 1 ? Math.max(...times) : null;
  const payStatus: PayStatus = paid
    ? 'paid'
    : cancelled
      ? 'not_due'
      : remaining === 0 && (usedCount > 0 || skippedCount > 0)
        ? 'due'
        : 'not_due';
  const status: AppointmentStatus = cancelled
    ? 'cancelled'
    : remaining === 0 && usedCount > 0
      ? 'done'
      : usedCount > 0 || skippedCount > 0
        ? 'in_progress'
        : 'planned';
  return { usedCount, skippedCount, remaining, payStatus, status, startAt, endAt };
}

/**
 * 修改预约计划（首次时间 / 单次或多天 / 次数）后，重排服务记录：
 * - 已完成、已跳过的历史记录保留原时间，不篡改历史；
 * - 待服务记录按新计划顺延/前移；
 * - 多出来的待服务记录删除，缺少的补建；
 * - 重新推导 used_count / pay_status / status。
 */
export function reconcileVisitPlan(params: {
  existing: ExistingVisitLite[];
  mode: AppointmentMode;
  planCount: number;
  startAt: number;
  paid: boolean;
  cancelled: boolean;
}): ReconcilePlanResult {
  const { existing, mode, planCount, startAt, paid, cancelled } = params;
  const sorted = [...existing].sort((a, b) => a.visit_seq - b.visit_seq);
  const times = generateVisitTimes(startAt, planCount, mode);
  const keep: KeptVisit[] = [];
  const deleteIds: string[] = [];
  const add: { visit_seq: number; scheduled_at: number }[] = [];

  for (let i = 0; i < times.length; i += 1) {
    const old = sorted[i];
    if (!old) {
      add.push({ visit_seq: i + 1, scheduled_at: times[i] });
    } else if (old.status === 'planned') {
      keep.push({ id: old.id, visit_seq: i + 1, scheduled_at: times[i] });
    } else {
      keep.push({ id: old.id, visit_seq: i + 1, scheduled_at: old.scheduled_at });
    }
  }
  for (const old of sorted.slice(times.length)) {
    if (old.status === 'planned') {
      deleteIds.push(old.id);
    } else {
      // 已发生的历史记录不删，保留在末尾以维持账目与统计
      keep.push({ id: old.id, visit_seq: keep.length + add.length + 1, scheduled_at: old.scheduled_at });
    }
  }

  const projected = [
    ...keep.map((v) => ({ status: sorted.find((o) => o.id === v.id)?.status ?? ('planned' as VisitStatus), scheduled_at: v.scheduled_at })),
    ...add.map((v) => ({ status: 'planned' as VisitStatus, scheduled_at: v.scheduled_at })),
  ];
  const derived = deriveState(projected, paid, cancelled);
  return {
    keep, deleteIds, add,
    planCount: keep.length + add.length,
    usedCount: derived.usedCount,
    remaining: derived.remaining,
    startAt: derived.startAt,
    endAt: derived.endAt,
    payStatus: derived.payStatus,
    status: derived.status,
  };
}

export interface DeleteOneResult {
  remainingVisits: number;
  usedCount: number;
  remaining: number;
  planCount: number;
  mode: AppointmentMode;
  startAt: number | null;
  endAt: number | null;
  payStatus: PayStatus;
  status: AppointmentStatus;
}

/** 多天多次中仅删除一次上门后的联动推导；若剩余 0 条则整单应一并删除。 */
export function reconcileAfterDeleteOne(params: {
  existing: ExistingVisitLite[];
  deleteVisitId: string;
  cancelled: boolean;
}): DeleteOneResult {
  const remaining = params.existing
    .filter((v) => v.id !== params.deleteVisitId)
    .sort((a, b) => a.visit_seq - b.visit_seq);
  const d = deriveState(remaining, false, params.cancelled);
  return {
    remainingVisits: remaining.length,
    usedCount: d.usedCount,
    remaining: d.remaining,
    planCount: remaining.length,
    mode: remaining.length > 1 ? 'multi' : 'single',
    startAt: remaining.length ? d.startAt : null,
    endAt: d.endAt,
    payStatus: d.payStatus,
    status: d.status,
  };
}
