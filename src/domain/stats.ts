import type { PayStatus } from '../db/types.ts';

export interface StatsRow {
  service_type_name: string;
  price_cents: number;
  plan_count: number;
  pay_status: PayStatus;
  paid_cents: number | null;
  customer_name?: string;
  start_at?: number;
}

export interface TypeStat {
  name: string;
  count: number;
  dueCents: number;
  paidCents: number;
}

export interface CustomerStat {
  name: string;
  count: number;
  dueCents: number;
  paidCents: number;
}

export interface MonthStat {
  month: string;
  count: number;
  dueCents: number;
  paidCents: number;
}

export interface StatsResult {
  dueCents: number;
  paidCents: number;
  notDueCents: number;
  totalCount: number;
  byType: TypeStat[];
  byCustomer: CustomerStat[];
  monthly: MonthStat[];
}

export function expectedCents(row: Pick<StatsRow, 'price_cents' | 'plan_count'>): number {
  return row.price_cents * Math.max(1, row.plan_count);
}

/** 本地年月键 YYYY-MM，使用设备本地时区，与展示日期一致。 */
export function monthKey(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** 统计口径：应收只算 due，已收只算 paid，not_due（含多次中间阶段）不算欠款。 */
export function computeStats(rows: StatsRow[]): StatsResult {
  const byType = new Map<string, TypeStat>();
  const byCustomer = new Map<string, CustomerStat>();
  const monthly = new Map<string, MonthStat>();
  let dueCents = 0;
  let paidCents = 0;
  let notDueCents = 0;

  for (const row of rows) {
    const expected = expectedCents(row);
    const due = row.pay_status === 'due' ? expected : 0;
    const paid = row.pay_status === 'paid' ? (row.paid_cents ?? expected) : 0;
    // 按 pay_status 归类，实收为 0 的 paid 记录仍归已收，避免状态漂移。
    if (row.pay_status === 'due') dueCents += expected;
    else if (row.pay_status === 'paid') paidCents += row.paid_cents ?? expected;
    else notDueCents += expected;

    const incNamed = (map: Map<string, TypeStat>, key: string) => {
      const stat = map.get(key) ?? { name: key, count: 0, dueCents: 0, paidCents: 0 };
      stat.count += 1;
      stat.dueCents += due;
      stat.paidCents += paid;
      map.set(key, stat);
    };
    incNamed(byType, row.service_type_name);
    if (row.customer_name) incNamed(byCustomer, row.customer_name);
    if (row.start_at != null) {
      const key = monthKey(row.start_at);
      const stat = monthly.get(key) ?? { month: key, count: 0, dueCents: 0, paidCents: 0 };
      stat.count += 1;
      stat.dueCents += due;
      stat.paidCents += paid;
      monthly.set(key, stat);
    }
  }

  const rank = <T extends TypeStat>(a: T, b: T) => (b.paidCents + b.dueCents) - (a.paidCents + a.dueCents);
  return {
    dueCents,
    paidCents,
    notDueCents,
    totalCount: rows.length,
    byType: [...byType.values()].sort(rank),
    byCustomer: [...byCustomer.values()].sort(rank),
    monthly: [...monthly.values()].sort((a, b) => a.month.localeCompare(b.month)),
  };
}
