import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { lightPalette, darkPalette, seriesColor } from '../src/theme.ts';
import { buildMonthGrid } from '../src/utils/date.ts';
import { buildStatsRange, parseDateInput, startOfWeek, endOfWeek } from '../src/domain/statsPeriod.ts';
import { reconcileVisitPlan, reconcileAfterDeleteOne } from '../src/domain/appointmentEdit.ts';
import { deleteVisitOnly, updateAppointment } from '../src/dao/appointments.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const at = (y, m, d, h = 9) => new Date(y, m, d, h).getTime();

test('v1.4 双主题包含新增层次色板与渐变字段', () => {
  const keys = [
    'primaryEnd', 'accent', 'accentSoft', 'gold', 'goldSoft',
    'successSoft', 'warningSoft', 'dangerSoft', 'heroFrom', 'heroTo', 'shadow',
  ];
  for (const k of keys) {
    assert.match(lightPalette[k], /^#[0-9A-Fa-f]{6}$/, `lightPalette.${k} 应为十六进制颜色`);
    assert.match(darkPalette[k], /^#[0-9A-Fa-f]{6}$/, `darkPalette.${k} 应为十六进制颜色`);
    assert.notEqual(lightPalette[k], darkPalette[k], `${k} 明暗应有区分`);
  }
  assert.equal(seriesColor(lightPalette, 0), lightPalette.primary);
  assert.equal(seriesColor(lightPalette, 1), lightPalette.accent);
  assert.equal(seriesColor(lightPalette, 5), lightPalette.primary);
});

test('完整月历网格覆盖整月所有日期且按周补位', () => {
  for (const [year, month, expected] of [[2026, 11, 31], [2026, 1, 28], [2028, 1, 29]]) {
    const cells = buildMonthGrid(year, month);
    assert.equal(cells.length % 7, 0);
    assert.equal(cells.filter((c) => c.inMonth).length, expected);
    assert.equal(cells.filter((c) => c.inMonth).map((c) => c.day).join(','),
      Array.from({ length: expected }, (_, i) => i + 1).join(','));
  }
});

test('统计区间：当日 / 本周（周一起）/ 本月 / 自定义', () => {
  const now = at(2026, 11, 27, 15); // 周日
  const day = buildStatsRange('day', now);
  assert.equal(day.label, '2026-12-27');
  assert.equal(new Date(day.from).getDate(), 27);
  assert.equal(new Date(day.to).getHours(), 23);

  assert.equal(new Date(startOfWeek(now)).getDay(), 1);
  assert.equal(new Date(startOfWeek(now)).getDate(), 21);
  assert.equal(new Date(endOfWeek(now)).getDate(), 27);
  const week = buildStatsRange('week', now);
  assert.equal(week.label, '2026-12-21 ~ 2026-12-27');

  const month = buildStatsRange('month', now);
  assert.equal(month.label, '2026 年 12 月');
  assert.equal(new Date(month.from).getDate(), 1);
  assert.equal(new Date(month.to).getDate(), 31);

  const custom = buildStatsRange('custom', now, '2026-12-01', '2026-12-15');
  assert.equal(custom.label, '2026-12-01 ~ 2026-12-15');
  assert.equal(custom.to > custom.from, true);
});

test('自定义日期格式与起止校验', () => {
  assert.equal(parseDateInput('2026-02-30'), null);
  assert.equal(parseDateInput('2026-12-1'), null);
  assert.equal(parseDateInput('abc'), null);
  assert.equal(buildStatsRange('custom', Date.now(), '2026-12-20', '2026-12-10'), null);
  assert.equal(buildStatsRange('custom', Date.now(), '', '2026-12-10'), null);
});

test('修改多次预约：扩展天数补建计划，缩短天数删除待服务并联动收费状态', () => {
  const existing = Array.from({ length: 3 }, (_, i) => ({
    id: `v${i + 1}`, visit_seq: i + 1, scheduled_at: at(2026, 11, 21 + i, 9), status: 'planned',
  }));
  const grown = reconcileVisitPlan({
    existing, mode: 'multi', planCount: 5, startAt: at(2026, 11, 21, 9), paid: false, cancelled: false,
  });
  assert.equal(grown.keep.length, 3);
  assert.equal(grown.add.length, 2);
  assert.equal(grown.planCount, 5);
  assert.equal(grown.payStatus, 'not_due');

  const shrunk = reconcileVisitPlan({
    existing, mode: 'multi', planCount: 2, startAt: at(2026, 11, 21, 9), paid: false, cancelled: false,
  });
  assert.deepEqual(shrunk.deleteIds, ['v3']);
  assert.equal(shrunk.planCount, 2);
  assert.equal(shrunk.endAt, at(2026, 11, 22, 9));
});

test('修改计划保留已完成/已跳过的历史时间，不篡改历史', () => {
  const existing = [
    { id: 'v1', visit_seq: 1, scheduled_at: at(2026, 11, 21, 9), status: 'done' },
    { id: 'v2', visit_seq: 2, scheduled_at: at(2026, 11, 22, 9), status: 'skipped' },
    { id: 'v3', visit_seq: 3, scheduled_at: at(2026, 11, 23, 9), status: 'planned' },
  ];
  const plan = reconcileVisitPlan({
    existing, mode: 'multi', planCount: 4, startAt: at(2026, 12, 1, 14), paid: false, cancelled: false,
  });
  assert.equal(plan.keep.find((v) => v.id === 'v1').scheduled_at, at(2026, 11, 21, 9));
  assert.equal(plan.keep.find((v) => v.id === 'v2').scheduled_at, at(2026, 11, 22, 9));
  assert.equal(plan.keep.find((v) => v.id === 'v3').scheduled_at, at(2026, 12, 3, 14));
  assert.equal(plan.add.length, 1);
  assert.equal(plan.usedCount, 1);
  assert.equal(plan.remaining, 2);
  assert.equal(plan.status, 'in_progress');
});

test('仅删一次：减少计划次数，删掉最后一条待服务后触发应收，删完则返回 0', () => {
  const base = [
    { id: 'v1', visit_seq: 1, scheduled_at: at(2026, 11, 21, 9), status: 'done' },
    { id: 'v2', visit_seq: 2, scheduled_at: at(2026, 11, 22, 9), status: 'done' },
    { id: 'v3', visit_seq: 3, scheduled_at: at(2026, 11, 23, 9), status: 'planned' },
  ];
  const r1 = reconcileAfterDeleteOne({ existing: base, deleteVisitId: 'v2', cancelled: false });
  assert.equal(r1.planCount, 2);
  assert.equal(r1.usedCount, 1);
  assert.equal(r1.payStatus, 'not_due');

  const r2 = reconcileAfterDeleteOne({ existing: base, deleteVisitId: 'v3', cancelled: false });
  assert.equal(r2.planCount, 2);
  assert.equal(r2.remaining, 0);
  assert.equal(r2.payStatus, 'due');
  assert.equal(r2.status, 'done');

  const r3 = reconcileAfterDeleteOne({ existing: base.slice(2), deleteVisitId: 'v3', cancelled: false });
  assert.equal(r3.remainingVisits, 0);
  assert.equal(r3.payStatus, 'not_due');
});

/** 支持 v1.4 新增语句的 SQLite 内存替身 */
class EditableFakeDB {
  constructor() {
    this.customers = [{ id: 'c1', name: '张姐', phone: '13800000000', address: '望京SOHO' }];
    this.appointments = [];
    this.visits = [];
  }
  async withTransactionAsync(cb) { return cb(); }
  async getFirstAsync(sql, ...p) {
    if (sql.includes('SELECT * FROM service_visits WHERE id = ?')) return this.visits.find((v) => v.id === p[0] && v.deleted_at == null) ?? null;
    if (sql.includes('SELECT * FROM appointments WHERE id = ?')) return this.appointments.find((a) => a.id === p[0] && a.deleted_at == null) ?? null;
    if (sql.includes('SELECT * FROM customers WHERE id = ?')) return this.customers.find((c) => c.id === p[0]) ?? null;
    return null;
  }
  async getAllAsync(sql, ...p) {
    if (sql.includes('FROM service_visits WHERE appointment_id')) {
      return this.visits.filter((v) => v.appointment_id === p[0] && v.deleted_at == null).sort((a, b) => a.visit_seq - b.visit_seq);
    }
    return [];
  }
  async runAsync(sql, ...p) {
    if (sql.startsWith('INSERT INTO service_visits')) {
      this.visits.push({ id: p[0], appointment_id: p[1], visit_seq: p[2], scheduled_at: p[3], status: 'planned', note: null, deleted_at: null });
    } else if (sql.startsWith('UPDATE service_visits SET deleted_at=?')) {
      for (const v of this.visits) {
        if (v.deleted_at != null) continue;
        if (sql.includes('appointment_id=?') ? v.appointment_id === p[2] : v.id === p[2]) v.deleted_at = p[0];
      }
    } else if (sql.startsWith('UPDATE appointments SET deleted_at=?')) {
      const a = this.appointments.find((item) => item.id === p[2] && item.deleted_at == null);
      if (a) a.deleted_at = p[0];
    } else if (sql.startsWith('DELETE FROM service_visits WHERE id = ?')) {
      this.visits = this.visits.filter((v) => v.id !== p[0]);
    } else if (sql.startsWith('DELETE FROM appointments WHERE id = ?')) {
      this.appointments = this.appointments.filter((a) => a.id !== p[0]);
    } else if (sql.startsWith('UPDATE service_visits SET visit_seq')) {
      const hasScheduled = sql.includes('scheduled_at=?');
      const target = this.visits.find((v) => v.id === (hasScheduled ? p[3] : p[2]));
      Object.assign(target, hasScheduled ? { visit_seq: p[0], scheduled_at: p[1] } : { visit_seq: p[0] });
    } else if (sql.startsWith('UPDATE customers SET name')) {
      Object.assign(this.customers.find((c) => c.id === p[4]), { name: p[0], phone: p[1], address: p[2] });
    } else if (sql.startsWith('UPDATE appointments SET\n        service_type_id')) {
      Object.assign(this.appointments.find((a) => a.id === p[12]), {
        service_type_id: p[0], service_type_name: p[1], mode: p[2], start_at: p[3], end_at: p[4],
        plan_count: p[5], used_count: p[6], price_cents: p[7], status: p[8], pay_status: p[9], note: p[10],
      });
    } else if (sql.startsWith('UPDATE appointments SET mode=?')) {
      Object.assign(this.appointments.find((a) => a.id === p[8]), {
        mode: p[0], start_at: p[1], end_at: p[2], plan_count: p[3], used_count: p[4], status: p[5], pay_status: p[6],
      });
    }
    return { changes: 1 };
  }
}

function seededEditableDB() {
  const db = new EditableFakeDB();
  const id = 'a1';
  db.appointments.push({
    id, customer_id: 'c1', service_type_id: 's1', service_type_name: '输液', mode: 'multi',
    start_at: at(2026, 11, 21, 9), end_at: at(2026, 11, 23, 9), plan_count: 3, used_count: 0,
    price_cents: 1500, status: 'planned', pay_status: 'not_due', note: null,
  });
  db.visits = [0, 1, 2].map((i) => ({
    id: `v${i + 1}`, appointment_id: id, visit_seq: i + 1,
    scheduled_at: at(2026, 11, 21 + i, 9), status: 'planned', note: null,
  }));
  return db;
}

test('DAO 仅删一次：多天预约次数 3→2，服务记录与 end_at 同步（软删除）', async () => {
  const db = seededEditableDB();
  const res = await deleteVisitOnly(db, 'v3');
  assert.equal(res.remainingVisits, 2);
  assert.equal(db.visits.filter((v) => v.deleted_at == null).length, 2);
  assert.ok(db.visits.find((v) => v.id === 'v3').deleted_at != null, '删除的记录应保留并打上 deleted_at');
  assert.equal(db.appointments[0].plan_count, 2);
  assert.equal(db.appointments[0].end_at, at(2026, 11, 22, 9));
  assert.equal(db.appointments[0].pay_status, 'not_due');
});

test('DAO 删除最后一条记录时整单进入回收站', async () => {
  const db = seededEditableDB();
  await deleteVisitOnly(db, 'v1');
  await deleteVisitOnly(db, 'v2');
  const res = await deleteVisitOnly(db, 'v3');
  assert.equal(res.remainingVisits, 0);
  assert.equal(db.appointments.filter((a) => a.deleted_at == null).length, 0);
  assert.equal(db.visits.filter((v) => v.deleted_at == null).length, 0);
  assert.ok(db.appointments[0].deleted_at != null);
  assert.equal(db.visits.filter((v) => v.deleted_at != null).length, 3);
});

test('DAO 修改预约：改客户地址与扩展次数联动，已收款拒绝结构性修改', async () => {
  const db = seededEditableDB();
  await updateAppointment(db, 'a1', {
    customerAddress: '新地址 8 号',
    startAt: at(2026, 12, 1, 14),
    mode: 'multi',
    planCount: 4,
  });
  assert.equal(db.customers[0].address, '新地址 8 号');
  assert.equal(db.visits.length, 4);
  assert.equal(db.appointments[0].plan_count, 4);
  assert.equal(db.appointments[0].start_at, at(2026, 12, 1, 14));

  db.appointments[0].pay_status = 'paid';
  await assert.rejects(() => updateAppointment(db, 'a1', { startAt: at(2026, 12, 5, 9) }), /已收款/);
  await assert.rejects(() => deleteVisitOnly(db, 'v1'), /已收款/);
});

test('v1.4 页面结构：Tab 图标、完整月历、统计区间、设置五大分区', () => {
  const tabs = read('app/(tabs)/_layout.tsx');
  assert.ok(tabs.includes('getTabIconName'), 'Tab 应通过路由名解析图标');
  const tabIcons = read('src/domain/tabIcons.ts');
  for (const icon of ['calendar-outline', 'people-outline', 'bar-chart-outline', 'settings-outline']) {
    assert.ok(tabIcons.includes(icon), `Tab 缺少图标 ${icon}`);
  }
  const today = read('app/(tabs)/today/index.tsx');
  assert.ok(today.includes('<MonthCalendar'), '今日排期应使用完整月历');
  assert.ok(today.includes('仅删本次') && today.includes('删除整笔'), '多次预约删除应有范围确认');
  assert.ok(today.includes('/appointment/edit'), '列表应可跳转修改页');
  const stats = read('app/(tabs)/stats/index.tsx');
  const statsPeriod = read('src/domain/statsPeriod.ts');
  assert.ok(stats.includes('STATS_PERIOD_OPTIONS') && stats.includes('buildStatsRange'));
  for (const label of ['当日', '本周', '本月', '自定义']) assert.ok(statsPeriod.includes(label));
  const settings = read('app/(tabs)/settings/index.tsx');
  for (const title of ['外观', '服务类型', '云端 AI', '数据备份导出', '关于 App']) {
    assert.ok(settings.includes(`title="${title}"`), `设置页缺少分区 ${title}`);
  }
  const edit = read('app/appointment/edit.tsx');
  assert.ok(edit.includes('updateAppointment') && edit.includes('deleteAppointment'));
});
