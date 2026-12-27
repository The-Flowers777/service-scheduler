import { DAY_MS, endOfDay, endOfMonth, formatDate, startOfDay, startOfMonth } from '../utils/date.ts';

export type StatsPeriodKey = 'day' | 'week' | 'month' | 'custom';

export interface StatsRange {
  from: number;
  to: number;
  label: string;
  key: StatsPeriodKey;
}

/** 自然周（周一至周日）起点 */
export function startOfWeek(ts: number): number {
  const d = new Date(ts);
  return startOfDay(new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7)).getTime());
}

export function endOfWeek(ts: number): number {
  return startOfWeek(ts) + 7 * DAY_MS - 1;
}

/** 解析 YYYY-MM-DD 为本地当日 00:00；非法格式返回 null。 */
export function parseDateInput(text: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text.trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const d = new Date(year, month - 1, day);
  if (d.getFullYear() !== year || d.getMonth() !== month - 1 || d.getDate() !== day) return null;
  return d.getTime();
}

/**
 * 构建统计区间；自定义区间无效（未填全、格式错、起止倒置）时返回 null。
 * 统计归属口径：按预约首次上门日 start_at 落在区间内计一次，避免跨月重复计算。
 */
export function buildStatsRange(
  key: StatsPeriodKey,
  now: number = Date.now(),
  customFrom?: string,
  customTo?: string,
): StatsRange | null {
  if (key === 'day') {
    return { from: startOfDay(now), to: endOfDay(now), label: formatDate(now), key };
  }
  if (key === 'week') {
    const from = startOfWeek(now);
    const to = endOfWeek(now);
    return { from, to, label: `${formatDate(from)} ~ ${formatDate(to)}`, key };
  }
  if (key === 'month') {
    const d = new Date(now);
    return { from: startOfMonth(now), to: endOfMonth(now), label: `${d.getFullYear()} 年 ${d.getMonth() + 1} 月`, key };
  }
  const from = customFrom ? parseDateInput(customFrom) : null;
  const to = customTo ? parseDateInput(customTo) : null;
  if (from == null || to == null || from > to) return null;
  return {
    from: startOfDay(from),
    to: endOfDay(to),
    label: `${formatDate(from)} ~ ${formatDate(to)}`,
    key,
  };
}

export const STATS_PERIOD_OPTIONS: { key: StatsPeriodKey; label: string; icon: 'today-outline' | 'calendar-outline' | 'calendar' | 'options-outline' }[] = [
  { key: 'day', label: '当日', icon: 'today-outline' },
  { key: 'week', label: '本周', icon: 'calendar-outline' },
  { key: 'month', label: '本月', icon: 'calendar' },
  { key: 'custom', label: '自定义', icon: 'options-outline' },
];
