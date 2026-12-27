import test from 'node:test';
import assert from 'node:assert/strict';
import { buildWeekStrip, dateKey } from '../src/utils/date.ts';
import { isAppointmentCompleted, sortDayAppointments } from '../src/domain/listOrder.ts';

test('buildWeekStrip 返回从周一开始的连续两周（14 天，2 行）', () => {
  // 2026-12-27 是周日
  const anchor = new Date(2026, 11, 27, 15, 30).getTime();
  const days = buildWeekStrip(anchor, 2);
  assert.equal(days.length, 14);
  assert.equal(new Date(days[0]).getDay(), 1, '首日应为周一');
  assert.equal(dateKey(days[0]), '2026-12-21');
  assert.equal(dateKey(days[6]), '2026-12-27');
  assert.equal(dateKey(days[7]), '2026-12-28');
  assert.equal(dateKey(days[13]), '2027-01-03');
  for (let i = 1; i < days.length; i += 1) {
    assert.equal(days[i] - days[i - 1], 86_400_000, '日期应按自然日连续');
  }
});

test('buildWeekStrip 支持 3 周（3 行）', () => {
  const days = buildWeekStrip(new Date(2026, 11, 23).getTime(), 3);
  assert.equal(days.length, 21);
  assert.equal(dateKey(days[20]), '2027-01-10');
});

test('isAppointmentCompleted 仅将 done 或 paid 视为已完成', () => {
  assert.equal(isAppointmentCompleted({ status: 'done', pay_status: 'due' }), true);
  assert.equal(isAppointmentCompleted({ status: 'in_progress', pay_status: 'paid' }), true);
  assert.equal(isAppointmentCompleted({ status: 'planned', pay_status: 'not_due' }), false);
  assert.equal(isAppointmentCompleted({ status: 'in_progress', pay_status: 'due' }), false);
});

test('sortDayAppointments 将已完成排到最后，各自按开始时间升序且不修改原数组', () => {
  const rows = [
    { id: 'done-1', status: 'done', pay_status: 'paid', start_at: 300 },
    { id: 'todo-2', status: 'planned', pay_status: 'not_due', start_at: 200 },
    { id: 'todo-1', status: 'in_progress', pay_status: 'not_due', start_at: 100 },
    { id: 'done-2', status: 'done', pay_status: 'due', start_at: 400 },
  ];
  const sorted = sortDayAppointments(rows);
  assert.deepEqual(sorted.map((r) => r.id), ['todo-1', 'todo-2', 'done-1', 'done-2']);
  assert.deepEqual(rows.map((r) => r.id), ['done-1', 'todo-2', 'todo-1', 'done-2'], '原数组不应被修改');
});
