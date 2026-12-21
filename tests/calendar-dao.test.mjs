import test from 'node:test';
import assert from 'node:assert/strict';
import { listActiveDateKeys, listAppointmentsOnDate } from '../src/dao/appointments.ts';

const at = (y, m, d, h = 9) => new Date(y, m, d, h).getTime();

class FakeDB {
  constructor(appointments, visits) {
    this.appointments = appointments;
    this.visits = visits;
  }
  async getAllAsync(sql, ...params) {
    if (sql.includes('SELECT start_at AS d FROM appointments')) {
      return this.appointments
        .filter((a) => a.start_at >= params[0] && a.start_at <= params[1])
        .map((a) => ({ d: a.start_at }));
    }
    if (sql.includes('SELECT scheduled_at AS d FROM service_visits')) {
      return this.visits
        .filter((v) => v.scheduled_at >= params[0] && v.scheduled_at <= params[1])
        .map((v) => ({ d: v.scheduled_at }));
    }
    if (sql.includes('FROM appointments a JOIN customers c')) {
      return this.appointments.filter((a) => {
        const inRange = a.start_at >= params[0] && a.start_at <= params[1];
        const hasVisit = this.visits.some(
          (v) => v.appointment_id === a.id && v.scheduled_at >= params[2] && v.scheduled_at <= params[3],
        );
        return inRange || hasVisit;
      });
    }
    return [];
  }
}

test('日历打点合并预约开始日与每次上门日，且去重', async () => {
  const appointments = [
    { id: 'a1', start_at: at(2026, 11, 3, 10) },
    { id: 'a2', start_at: at(2026, 11, 8, 14) },
  ];
  const visits = [
    { appointment_id: 'a1', scheduled_at: at(2026, 11, 3, 10) },
    { appointment_id: 'a1', scheduled_at: at(2026, 11, 4, 10) },
    { appointment_id: 'a1', scheduled_at: at(2026, 11, 5, 10) },
    { appointment_id: 'a2', scheduled_at: at(2026, 11, 8, 14) },
    { appointment_id: 'a2', scheduled_at: at(2026, 11, 9, 14) },
  ];
  const db = new FakeDB(appointments, visits);
  const keys = await listActiveDateKeys(db, at(2026, 11, 1), at(2026, 11, 31, 23));
  assert.deepEqual(keys.sort(), ['2026-12-03', '2026-12-04', '2026-12-05', '2026-12-08', '2026-12-09']);
});

test('日期范围外的预约不参与打点', async () => {
  const db = new FakeDB(
    [{ id: 'a1', start_at: at(2026, 10, 31, 10) }, { id: 'a2', start_at: at(2026, 12, 1, 10) }],
    [{ appointment_id: 'a1', scheduled_at: at(2026, 11, 1, 10) }],
  );
  const keys = await listActiveDateKeys(db, at(2026, 11, 1), at(2026, 11, 30, 23));
  assert.deepEqual(keys, ['2026-12-01']);
});

test('点选某天可查出当天开始 + 当天上门的预约，不重不漏', async () => {
  const appointments = [
    { id: 'a1', start_at: at(2026, 11, 3, 10) },
    { id: 'a2', start_at: at(2026, 11, 1, 10) },
    { id: 'a3', start_at: at(2026, 11, 5, 10) },
  ];
  const visits = [
    { appointment_id: 'a1', scheduled_at: at(2026, 11, 3, 10) },
    { appointment_id: 'a1', scheduled_at: at(2026, 11, 4, 10) },
    { appointment_id: 'a2', scheduled_at: at(2026, 11, 4, 14) },
    { appointment_id: 'a3', scheduled_at: at(2026, 11, 5, 10) },
  ];
  const db = new FakeDB(appointments, visits);
  const rows = await listAppointmentsOnDate(db, at(2026, 11, 4), at(2026, 11, 4, 23));
  assert.equal(rows.length, 2);
  assert.deepEqual(rows.map((r) => r.id).sort(), ['a1', 'a2']);
});
