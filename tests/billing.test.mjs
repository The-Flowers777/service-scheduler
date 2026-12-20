import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canCollect,
  dueAmountCents,
  nextPayStatusOnCompletion,
  paidAmountCents,
  payStatusLabel,
} from '../src/domain/billing.ts';

test('单次服务完成，最后一条触发应收', () => {
  assert.equal(nextPayStatusOnCompletion({ remaining: 0, current: 'not_due' }), 'due');
});

test('多天多次中间阶段保持未到期', () => {
  assert.equal(nextPayStatusOnCompletion({ remaining: 2, current: 'not_due' }), 'not_due');
  assert.equal(nextPayStatusOnCompletion({ remaining: 1, current: 'not_due' }), 'not_due');
  assert.equal(nextPayStatusOnCompletion({ remaining: 0, current: 'not_due' }), 'due');
});

test('已收款状态幂等，不因重复完成回退', () => {
  assert.equal(nextPayStatusOnCompletion({ remaining: 0, current: 'paid' }), 'paid');
});

test('取消的预约保持未到期', () => {
  assert.equal(nextPayStatusOnCompletion({ remaining: 0, current: 'not_due', cancelled: true }), 'not_due');
});

test('只有 due 可以收款', () => {
  assert.equal(canCollect('not_due'), false);
  assert.equal(canCollect('due'), true);
  assert.equal(canCollect('paid'), false);
});

test('应收与实收金额口径', () => {
  const appointment = { price_cents: 12000, plan_count: 3, paid_cents: null };
  assert.equal(dueAmountCents(appointment), 36000);
  assert.equal(paidAmountCents(appointment), 36000);
  assert.equal(paidAmountCents({ ...appointment, paid_cents: 35000 }), 35000);
  assert.equal(payStatusLabel('due'), '应收');
});
