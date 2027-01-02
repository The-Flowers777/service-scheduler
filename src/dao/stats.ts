import type { SQLiteDatabase } from 'expo-sqlite';
import type { CustomerStat, MonthStat, StatsResult, TypeStat } from '../domain/stats.ts';

/** 与 domain/stats.ts 完全一致的统计口径，下沉到 SQLite 聚合，避免全表拉取到 JS。 */
const EXPECTED = '(a.price_cents * (CASE WHEN a.plan_count > 1 THEN a.plan_count ELSE 1 END))';
const DUE = `(CASE WHEN a.pay_status = 'due' THEN ${EXPECTED} ELSE 0 END)`;
const PAID = `(CASE WHEN a.pay_status = 'paid' THEN COALESCE(a.paid_cents, ${EXPECTED}) ELSE 0 END)`;
const AGG_COLUMNS = `COUNT(*) AS count, SUM(${DUE}) AS dueCents, SUM(${PAID}) AS paidCents, SUM(${EXPECTED}) AS totalCents`;

interface AggRow {
  name?: string;
  month?: string;
  count: number;
  dueCents: number | null;
  paidCents: number | null;
  totalCents: number | null;
}

/** 按时间段做数据库侧多维聚合：总览 + 服务类型 + 客户排行 + 月度趋势。 */
export async function aggregateStats(db: SQLiteDatabase, from: number, to: number): Promise<StatsResult> {
  const [types, customers, months] = await Promise.all([
    db.getAllAsync<AggRow>(
      `SELECT a.service_type_name AS name, ${AGG_COLUMNS}
       FROM appointments a
       WHERE a.deleted_at IS NULL AND a.start_at BETWEEN ? AND ?
       GROUP BY a.service_type_name
       ORDER BY (SUM(${DUE}) + SUM(${PAID})) DESC`,
      from, to,
    ),
    db.getAllAsync<AggRow>(
      `SELECT c.name AS name, ${AGG_COLUMNS}
       FROM appointments a JOIN customers c ON c.id = a.customer_id
       WHERE a.deleted_at IS NULL AND a.start_at BETWEEN ? AND ?
       GROUP BY c.id, c.name
       ORDER BY (SUM(${DUE}) + SUM(${PAID})) DESC`,
      from, to,
    ),
    db.getAllAsync<AggRow>(
      `SELECT strftime('%Y-%m', a.start_at / 1000, 'unixepoch', 'localtime') AS month, ${AGG_COLUMNS}
       FROM appointments a
       WHERE a.deleted_at IS NULL AND a.start_at BETWEEN ? AND ?
       GROUP BY month
       ORDER BY month ASC`,
      from, to,
    ),
  ]);

  const byType: TypeStat[] = types.map((r) => ({
    name: r.name ?? '未分类', count: r.count, dueCents: r.dueCents ?? 0, paidCents: r.paidCents ?? 0,
  }));
  const byCustomer: CustomerStat[] = customers.map((r) => ({
    name: r.name ?? '未知客户', count: r.count, dueCents: r.dueCents ?? 0, paidCents: r.paidCents ?? 0,
  }));
  const monthly: MonthStat[] = months.map((r) => ({
    month: r.month ?? '', count: r.count, dueCents: r.dueCents ?? 0, paidCents: r.paidCents ?? 0,
  }));

  let allExpected = 0;
  let dueCents = 0;
  let paidCents = 0;
  let totalCount = 0;
  for (const r of types) {
    dueCents += r.dueCents ?? 0;
    paidCents += r.paidCents ?? 0;
    allExpected += r.totalCents ?? 0;
    totalCount += r.count;
  }

  return {
    dueCents,
    paidCents,
    notDueCents: Math.max(0, allExpected - dueCents - paidCents),
    totalCount,
    byType,
    byCustomer,
    monthly,
  };
}
