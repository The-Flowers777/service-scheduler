import type { PayStatus } from '../db/types.ts';

/**
 * 收费状态机：收费是预约级动作，由服务完成度自动驱动。
 * not_due -> due -> paid；中间阶段（还有未完成服务）永远保持 not_due。
 */
export function nextPayStatusOnCompletion(args: {
  remaining: number;
  current: PayStatus;
  cancelled?: boolean;
}): PayStatus {
  if (args.current === 'paid') return 'paid';
  if (args.cancelled) return 'not_due';
  return args.remaining > 0 ? 'not_due' : 'due';
}

export function canCollect(status: PayStatus): boolean {
  return status === 'due';
}

/** 应收金额 = 下单单价快照 × 计划次数。 */
export function dueAmountCents(a: { price_cents: number; plan_count: number }): number {
  return a.price_cents * Math.max(1, a.plan_count);
}

/** 实收金额允许与应收不同（抹零、优惠、跳过某天）。 */
export function paidAmountCents(a: { paid_cents: number | null; price_cents: number; plan_count: number }): number {
  return a.paid_cents ?? dueAmountCents(a);
}

export function payStatusLabel(status: PayStatus): string {
  if (status === 'due') return '应收';
  if (status === 'paid') return '已收';
  return '未到期';
}
