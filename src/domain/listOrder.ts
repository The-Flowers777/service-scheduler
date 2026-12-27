/** 已完成的预约：服务状态为 done 或收费已结清（paid）。 */
export interface CompletionLike {
  status: string;
  pay_status: string;
}

export function isAppointmentCompleted(item: CompletionLike): boolean {
  return item.status === 'done' || item.pay_status === 'paid';
}

/**
 * 当日预约排序：未完成在前、已完成在后，各自按开始时间升序。
 * 用于「已完成的记录用特别颜色并排到最下面」的展示规则。
 */
export function sortDayAppointments<T extends CompletionLike & { start_at: number }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => {
    const da = isAppointmentCompleted(a) ? 1 : 0;
    const db = isAppointmentCompleted(b) ? 1 : 0;
    if (da !== db) return da - db;
    return a.start_at - b.start_at;
  });
}
