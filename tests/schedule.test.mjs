import test from 'node:test';
import assert from 'node:assert/strict';
import { generateVisitTimes, scheduleSummary } from '../src/domain/schedule.ts';

const base = new Date(2026, 11, 21, 15, 30).getTime();

test('单次预约只生成一条服务记录', () => {
  const times = generateVisitTimes(base, 5, 'single');
  assert.deepEqual(times, [base]);
});

test('多天多次按自然日生成，保留时分', () => {
  const times = generateVisitTimes(base, 4, 'multi');
  assert.equal(times.length, 4);
  assert.deepEqual(times.map((t) => new Date(t).getDate()), [21, 22, 23, 24]);
  assert.deepEqual(times.map((t) => new Date(t).getHours()), [15, 15, 15, 15]);
  assert.deepEqual(times.map((t) => new Date(t).getMinutes()), [30, 30, 30, 30]);
});

test('跨月连续生成正确', () => {
  const endOfMonth = new Date(2026, 11, 31, 9, 0).getTime();
  const times = generateVisitTimes(endOfMonth, 3, 'multi');
  assert.deepEqual(times.map((t) => new Date(t).getDate()), [31, 1, 2]);
  assert.equal(new Date(times[1]).getMonth(), 0);
});

test('排期摘要可读', () => {
  assert.match(scheduleSummary(generateVisitTimes(base, 3, 'multi')), /共 3 次/);
});
