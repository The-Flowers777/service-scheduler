import test from 'node:test';
import assert from 'node:assert/strict';
import { computeStats } from '../src/domain/stats.ts';

const rows = [
  { service_type_name: '理疗', price_cents: 12000, plan_count: 1, pay_status: 'paid', paid_cents: 12000 },
  { service_type_name: '理疗', price_cents: 12000, plan_count: 3, pay_status: 'not_due', paid_cents: null },
  { service_type_name: '换药', price_cents: 8000, plan_count: 1, pay_status: 'due', paid_cents: null },
  { service_type_name: '换药', price_cents: 8000, plan_count: 1, pay_status: 'paid', paid_cents: 7500 },
];

test('应收只算 due，已收只算 paid，未到期不算欠款', () => {
  const s = computeStats(rows);
  assert.equal(s.dueCents, 8000);
  assert.equal(s.paidCents, 19500);
  assert.equal(s.notDueCents, 36000);
  assert.equal(s.totalCount, 4);
});

test('按服务类型聚合且排序', () => {
  const s = computeStats(rows);
  assert.equal(s.byType.length, 2);
  const liLiao = s.byType.find((t) => t.name === '理疗');
  assert.equal(liLiao.count, 2);
  assert.equal(liLiao.paidCents, 12000);
  assert.equal(liLiao.dueCents, 0);
});

test('空数据返回全零', () => {
  const s = computeStats([]);
  assert.equal(s.paidCents, 0);
  assert.equal(s.dueCents, 0);
  assert.deepEqual(s.byType, []);
});
