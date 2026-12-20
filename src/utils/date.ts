export const DAY_MS = 86_400_000;

export function startOfDay(ts: number): number {
  const d = new Date(ts);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

export function endOfDay(ts: number): number {
  return startOfDay(ts) + DAY_MS - 1;
}

export function addDays(ts: number, days: number): number {
  const d = new Date(ts);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days, d.getHours(), d.getMinutes()).getTime();
}

/** 按自然日生成 N 条上门时间，保留原始时分（国内无夏令时）。 */
export function buildDailySchedule(startAt: number, count: number): number[] {
  const d = new Date(startAt);
  const result: number[] = [];
  for (let i = 0; i < Math.max(1, count); i += 1) {
    result.push(new Date(d.getFullYear(), d.getMonth(), d.getDate() + i, d.getHours(), d.getMinutes()).getTime());
  }
  return result;
}

export function isSameDay(a: number, b: number): boolean {
  return startOfDay(a) === startOfDay(b);
}

export function formatDate(ts: number | null | undefined): string {
  if (ts == null) return '—';
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function formatTime(ts: number | null | undefined): string {
  if (ts == null) return '—';
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function formatDateTime(ts: number | null | undefined): string {
  if (ts == null) return '—';
  return `${formatDate(ts)} ${formatTime(ts)}`;
}

export function relativeDayLabel(ts: number, now: number = Date.now()): string {
  const diff = Math.round((startOfDay(ts) - startOfDay(now)) / DAY_MS);
  if (diff === 0) return '今天';
  if (diff === 1) return '明天';
  if (diff === 2) return '后天';
  return formatDate(ts);
}

export function timeAt(base: number, hour: number, minute = 0): number {
  const d = new Date(base);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), hour, minute).getTime();
}
