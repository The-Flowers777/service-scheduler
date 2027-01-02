/** 月历圆点状态：待收款（最需关注）> 待服务 > 已完成。 */
export type DayMarkTone = 'todo' | 'due' | 'done';

const PRIORITY: Record<DayMarkTone, number> = { done: 1, todo: 2, due: 3 };

export interface CalendarMarkEntry {
  dateKey: string;
  /** 'cancelled' 不计入打点 */
  status: string;
  payStatus: string;
  /** 仅上门记录有：'planned' | 'done' | 'skipped' */
  visitStatus?: string;
}

/** 将预约开始日与上门日的状态合并为每个日期的最高优先级打点。 */
export function mergeCalendarMarks(entries: CalendarMarkEntry[]): Record<string, DayMarkTone> {
  const out: Record<string, DayMarkTone> = {};
  for (const e of entries) {
    if (e.status === 'cancelled' || !e.dateKey) continue;
    let tone: DayMarkTone;
    if (e.visitStatus) {
      tone = e.visitStatus === 'planned' ? 'todo' : e.payStatus === 'due' ? 'due' : 'done';
    } else {
      tone = e.payStatus === 'due' ? 'due' : (e.status === 'planned' || e.status === 'in_progress' || e.status === 'rescheduled') ? 'todo' : 'done';
    }
    const prev = out[e.dateKey];
    if (!prev || PRIORITY[tone] > PRIORITY[prev]) out[e.dateKey] = tone;
  }
  return out;
}
