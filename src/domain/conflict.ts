import { formatDate, formatTime } from '../utils/date.ts';

/** 同一时段上门的判定窗口：前后 30 分钟内视为撞单。 */
export const CONFLICT_WINDOW_MIN = 30;
export const CONFLICT_WINDOW_MS = CONFLICT_WINDOW_MIN * 60_000;

export type ConflictMode = 'block' | 'warn';

export interface ExistingVisitSlot {
  visit_id: string;
  appointment_id: string;
  scheduled_at: number;
  status: string;
  customer_name: string;
  service_type_name: string;
}

export interface VisitConflict {
  scheduledAt: number;
  visitId: string;
  appointmentId: string;
  customerName: string;
  serviceTypeName: string;
  deltaMin: number;
}

/** 在待检上门时间与已有上门时间之间查找 ±windowMin 分钟内的冲突，按 visit_id 去重。 */
export function findVisitConflicts(
  candidateTimes: number[],
  existing: ExistingVisitSlot[],
  windowMin: number = CONFLICT_WINDOW_MIN,
): VisitConflict[] {
  const windowMs = Math.max(0, windowMin) * 60_000;
  const seen = new Set<string>();
  const conflicts: VisitConflict[] = [];
  for (const t of candidateTimes) {
    for (const slot of existing) {
      if (slot.status === 'cancelled' || seen.has(slot.visit_id)) continue;
      const delta = Math.abs(slot.scheduled_at - t);
      if (delta > windowMs) continue;
      seen.add(slot.visit_id);
      conflicts.push({
        scheduledAt: t,
        visitId: slot.visit_id,
        appointmentId: slot.appointment_id,
        customerName: slot.customer_name,
        serviceTypeName: slot.service_type_name,
        deltaMin: Math.round(delta / 60_000),
      });
    }
  }
  return conflicts.sort((a, b) => a.scheduledAt - b.scheduledAt);
}

/** 冲突摘要文案：最多列出 3 处，避免弹窗过长。 */
export function formatVisitConflicts(conflicts: VisitConflict[]): string {
  if (conflicts.length === 0) return '';
  const lines = conflicts.slice(0, 3).map(
    (c) => `${formatDate(c.scheduledAt)} ${formatTime(c.scheduledAt)} 与「${c.customerName} · ${c.serviceTypeName}」相差 ${c.deltaMin} 分钟`,
  );
  return `${lines.join('；')}${conflicts.length > 3 ? ` 等 ${conflicts.length} 处` : ''}`;
}
