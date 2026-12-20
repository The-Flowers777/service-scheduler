import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cancelAppointment,
  completeVisit,
  createAppointment,
  markPaid,
  skipVisit,
} from '../src/dao/appointments.ts';

/** 内存版 SQLite 替身：只实现 DAO 用到的语句，用于验证事务内状态推进逻辑。 */
class FakeDB {
  constructor() {
    this.appointments = [];
    this.visits = [];
  }

  async withTransactionAsync(callback) { return callback(); }
  async execAsync() {}

  async getFirstAsync(sql, ...params) {
    if (sql.includes('SELECT COUNT(*) AS n FROM service_visits WHERE appointment_id')) {
      const n = this.visits.filter((v) => v.appointment_id === params[0] && !['done', 'skipped'].includes(v.status)).length;
      return { n };
    }
    if (sql.includes('SELECT * FROM service_visits WHERE id = ?')) {
      return this.visits.find((v) => v.id === params[0]) ?? null;
    }
    if (sql.includes('SELECT * FROM appointments WHERE id = ?')) {
      return this.appointments.find((a) => a.id === params[0]) ?? null;
    }
    return null;
  }

  async getAllAsync(sql, ...params) {
    if (sql.includes('FROM service_visits WHERE appointment_id')) {
      return this.visits.filter((v) => v.appointment_id === params[0]);
    }
    return [];
  }

  async runAsync(sql, ...params) {
    if (sql.startsWith('INSERT INTO appointments')) {
      this.appointments.push({
        id: params[0], customer_id: params[1], service_type_id: params[2],
        service_type_name: params[3], mode: params[4], start_at: params[5], end_at: params[6],
        plan_count: params[7], used_count: 0, price_cents: params[8], status: 'planned',
        pay_status: 'not_due', paid_at: null, paid_cents: null, note: params[9],
        created_at: params[10], updated_at: params[11],
      });
    } else if (sql.startsWith('INSERT INTO service_visits')) {
      this.visits.push({
        id: params[0], appointment_id: params[1], visit_seq: params[2], scheduled_at: params[3],
        actual_start: null, duration_min: null, status: 'planned', note: null,
        created_at: params[4], updated_at: params[5],
      });
    } else if (sql.includes("UPDATE service_visits SET status='done'")) {
      const v = this.visits.find((item) => item.id === params[4]);
      Object.assign(v, { status: 'done', actual_start: params[0], duration_min: params[1], note: params[2] ?? v.note });
    } else if (sql.includes("UPDATE service_visits SET status='skipped'")) {
      const v = this.visits.find((item) => item.id === params[2]);
      Object.assign(v, { status: 'skipped', note: params[0] ?? v.note });
    } else if (sql.includes('UPDATE appointments SET used_count')) {
      const a = this.appointments.find((item) => item.id === params[4]);
      Object.assign(a, { used_count: params[0], pay_status: params[1], status: params[2] });
    } else if (sql.includes('UPDATE appointments SET pay_status=?, status=?')) {
      const a = this.appointments.find((item) => item.id === params[3]);
      Object.assign(a, { pay_status: params[0], status: params[1] });
    } else if (sql.includes("UPDATE appointments SET pay_status='paid'")) {
      const a = this.appointments.find((item) => item.id === params[3]);
      Object.assign(a, { pay_status: 'paid', paid_cents: params[0], paid_at: params[1] });
    } else if (sql.includes("UPDATE appointments SET status='cancelled'")) {
      const a = this.appointments.find((item) => item.id === params[1]);
      Object.assign(a, { status: 'cancelled', pay_status: a.pay_status === 'paid' ? 'paid' : 'not_due' });
    } else if (sql.startsWith('DELETE FROM service_visits')) {
      this.visits = this.visits.filter((v) => v.appointment_id !== params[0]);
    } else if (sql.startsWith('DELETE FROM appointments')) {
      this.appointments = this.appointments.filter((a) => a.id !== params[0]);
    }
    return { changes: 1 };
  }
}

const baseInput = {
  customer_id: 'c1', service_type_name: '理疗', mode: 'multi',
  start_at: new Date(2026, 11, 21, 15, 0).getTime(),
  plan_count: 3, price_cents: 12000,
};

test('多天多次：下单生成 N 条，最后一条完成才转应收', async () => {
  const db = new FakeDB();
  const id = await createAppointment(db, baseInput);
  assert.equal(db.visits.length, 3);

  let r = await completeVisit(db, db.visits[0].id);
  assert.equal(r.payStatus, 'not_due');
  assert.equal(r.usedCount, 1);
  r = await completeVisit(db, db.visits[1].id);
  assert.equal(r.payStatus, 'not_due');
  assert.equal(r.remaining, 1);
  r = await completeVisit(db, db.visits[2].id);
  assert.equal(r.payStatus, 'due');
  assert.equal(r.usedCount, 3);
  assert.equal(db.appointments.find((a) => a.id === id).status, 'done');
});

test('单次：一条服务完成立即应收，可确认收款', async () => {
  const db = new FakeDB();
  const id = await createAppointment(db, { ...baseInput, mode: 'single', plan_count: 9 });
  assert.equal(db.visits.length, 1);
  const r = await completeVisit(db, db.visits[0].id);
  assert.equal(r.payStatus, 'due');
  await markPaid(db, id, 11500);
  assert.equal(db.appointments[0].pay_status, 'paid');
  assert.equal(db.appointments[0].paid_cents, 11500);
  await assert.rejects(() => markPaid(db, id, 100), /不能收款/);
});

test('跳过某天：不计次数，但全部处理后仍转应收', async () => {
  const db = new FakeDB();
  await createAppointment(db, baseInput);
  await skipVisit(db, db.visits[0].id, '客户临时外出');
  await skipVisit(db, db.visits[1].id);
  const r = await completeVisit(db, db.visits[2].id);
  assert.equal(r.payStatus, 'due');
  assert.equal(r.usedCount, 1);
});

test('取消预约：已完成记录保留，收费不进入应收', async () => {
  const db = new FakeDB();
  const id = await createAppointment(db, baseInput);
  await completeVisit(db, db.visits[0].id);
  await cancelAppointment(db, id);
  const r = await completeVisit(db, db.visits[1].id);
  await completeVisit(db, db.visits[2].id);
  assert.equal(r.payStatus, 'not_due');
  assert.equal(db.visits.filter((v) => v.status === 'done').length, 3);
  assert.equal(db.appointments[0].status, 'cancelled');
});

test('重复完成同一条服务不会重复计数', async () => {
  const db = new FakeDB();
  await createAppointment(db, baseInput);
  await completeVisit(db, db.visits[0].id);
  const r = await completeVisit(db, db.visits[0].id);
  assert.equal(r.unchanged, true);
  assert.equal(r.usedCount, 1);
});
