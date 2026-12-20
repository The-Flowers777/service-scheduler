import type { PayStatus } from '../db/types.ts';

export interface StatsRow {
  service_type_name: string;
  price_cents: number;
  plan_count: number;
  pay_status: PayStatus;
  paid_cents: number | null;
}

export interface TypeStat {
  name: string;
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
}

/** 统计口径：应收只算 due，已收只算 paid，not_due（含多次中间阶段）不算欠款。 */
export function computeStats(rows: StatsRow[]): StatsResult {
  const byType = new Map<string, TypeStat>();
  let dueCents = 0;
  let paidCents = 0;
  let notDueCents = 0;

  for (const row of rows) {
    const expected = row.price_cents * Math.max(1, row.plan_count);
    if (row.pay_status === 'due') dueCents += expected;
    else if (row.pay_status === 'paid') paidCents += row.paid_cents ?? expected;
    else notDueCents += expected;

    const key = row.service_type_name;
    const stat = byType.get(key) ?? { name: key, count: 0, dueCents: 0, paidCents: 0 };
    stat.count += 1;
    if (row.pay_status === 'due') stat.dueCents += expected;
    if (row.pay_status === 'paid') stat.paidCents += row.paid_cents ?? expected;
    byType.set(key, stat);
  }

  return {
    dueCents,
    paidCents,
    notDueCents,
    totalCount: rows.length,
    byType: [...byType.values()].sort((a, b) => (b.paidCents + b.dueCents) - (a.paidCents + a.dueCents)),
  };
}
