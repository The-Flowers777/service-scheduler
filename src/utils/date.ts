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

/** 本地日期键 YYYY-MM-DD，用作日历打点的 Map/Set key（避免 UTC 时区偏移）。 */
export function dateKey(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** 把路由传入的 YYYY-MM-DD 转成相对今天的天数偏移；格式非法返回 null。 */
export function dateOffsetFromKey(key: string, now: number = Date.now()): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key.trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const d = new Date(year, month - 1, day);
  if (d.getFullYear() !== year || d.getMonth() !== month - 1 || d.getDate() !== day) return null;
  return Math.round((startOfDay(d.getTime()) - startOfDay(now)) / DAY_MS);
}

export function startOfMonth(ts: number): number {
  const d = new Date(ts);
  return new Date(d.getFullYear(), d.getMonth(), 1).getTime();
}

export function endOfMonth(ts: number): number {
  const d = new Date(ts);
  return new Date(d.getFullYear(), d.getMonth() + 1, 0, 23, 59, 59, 999).getTime();
}

export function addMonths(ts: number, months: number): number {
  const d = new Date(ts);
  return new Date(d.getFullYear(), d.getMonth() + months, 1, 12).getTime();
}

/** 生成从 anchor 所在周周一开始的连续 N 周日期（每周 7 天，周一开头），用于 2–3 行紧凑周历。 */
export function buildWeekStrip(anchorTs: number, weeks = 2): number[] {
  const d = new Date(anchorTs);
  const monday = new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7)).getTime();
  const count = Math.max(1, Math.floor(weeks)) * 7;
  return Array.from({ length: count }, (_, i) => addDays(monday, i));
}

export interface MonthCell {
  ts: number;
  day: number;
  inMonth: boolean;
}

/** 生成月历网格：周一为每周首日，按实际需要 5 或 6 行，避免空白行导致高度跳变。 */
export function buildMonthGrid(year: number, month: number): MonthCell[] {
  const firstWeekday = (new Date(year, month, 1).getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells = Math.ceil((firstWeekday + daysInMonth) / 7) * 7;
  const result: MonthCell[] = [];
  for (let i = 0; i < cells; i += 1) {
    const d = new Date(year, month, 1 - firstWeekday + i);
    result.push({ ts: d.getTime(), day: d.getDate(), inMonth: d.getMonth() === month });
  }
  return result;
}
