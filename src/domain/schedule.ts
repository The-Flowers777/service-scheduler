import { buildDailySchedule, formatDateTime } from '../utils/date.ts';

/**
 * 单次 -> 1 条服务记录；多天多次 -> 按自然日连续生成 N 条。
 * end_at 仅作展示用，生成条数始终以 plan_count 为准。
 */
export function generateVisitTimes(startAt: number, planCount: number, mode: 'single' | 'multi'): number[] {
  if (mode === 'single') return [startAt];
  return buildDailySchedule(startAt, Math.max(1, planCount));
}

export function scheduleSummary(times: number[]): string {
  if (times.length === 0) return '无上门计划';
  if (times.length === 1) return formatDateTime(times[0]);
  return `${formatDateTime(times[0])} 起，共 ${times.length} 次`;
}
