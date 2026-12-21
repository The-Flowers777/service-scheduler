import test from 'node:test';
import assert from 'node:assert/strict';
import { dateKey, buildMonthGrid, startOfMonth, endOfMonth, addMonths, isSameDay } from '../src/utils/date.ts';

test('dateKey 使用本地日期且补零', () => {
  assert.equal(dateKey(new Date(2026, 11, 3, 23, 59).getTime()), '2026-12-03');
  assert.equal(dateKey(new Date(2026, 0, 25, 0, 1).getTime()), '2026-01-25');
});

test('buildMonthGrid 覆盖整月且周一开头', () => {
  const cells = buildMonthGrid(2026, 11);
  assert.equal(cells.length % 7, 0);
  assert.ok(cells.length >= 35 && cells.length <= 42);
  assert.equal(cells.filter((c) => c.inMonth).length, 31);
  assert.equal(new Date(cells[0].ts).getDay(), 1);
  const firstDayCell = cells.find((c) => c.inMonth && c.day === 1);
  assert.ok(firstDayCell);
});

test('buildMonthGrid 含跨月补位日', () => {
  const cells = buildMonthGrid(2026, 1);
  assert.ok(cells.some((c) => !c.inMonth));
  assert.equal(cells.filter((c) => c.inMonth).length, 28);
});

test('月份边界与切换', () => {
  const t = new Date(2026, 11, 15, 10, 30).getTime();
  assert.equal(dateKey(startOfMonth(t)), '2026-12-01');
  assert.equal(dateKey(endOfMonth(t)), '2026-12-31');
  assert.equal(dateKey(addMonths(t, 1)), '2027-01-01');
  assert.equal(dateKey(addMonths(t, -2)), '2026-10-01');
});

test('isSameDay 忽略时分', () => {
  const a = new Date(2026, 11, 3, 1, 2).getTime();
  const b = new Date(2026, 11, 3, 23, 59).getTime();
  assert.equal(isSameDay(a, b), true);
});
