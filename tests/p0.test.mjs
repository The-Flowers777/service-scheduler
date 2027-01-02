import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { SCHEMA_SQL, TABLE_COLUMNS, TABLE_NAMES } from '../src/db/schema.ts';
import { BACKUP_FORMAT_VERSION, createBackup, describeBackup, parseBackup, sanitizeBackupRows } from '../src/domain/backup.ts';
import { CONFLICT_WINDOW_MIN, findVisitConflicts, formatVisitConflicts } from '../src/domain/conflict.ts';
import { AppointmentConflictError, createAppointment, updateAppointment } from '../src/dao/appointments.ts';
import { dateOffsetFromKey } from '../src/utils/date.ts';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(rootDir, rel), 'utf8');

test('P0-1：日期键转天数偏移准确且拒绝非法日期', () => {
  const now = new Date(2027, 0, 2, 14, 0).getTime();
  assert.equal(dateOffsetFromKey('2027-01-02', now), 0);
  assert.equal(dateOffsetFromKey('2027-01-05', now), 3);
  assert.equal(dateOffsetFromKey('2026-12-30', now), -3);
  assert.equal(dateOffsetFromKey('2027-02-01', now), 30);
  assert.equal(dateOffsetFromKey('2027-02-31', now), null);
  assert.equal(dateOffsetFromKey('2027/01/05', now), null);
  assert.equal(dateOffsetFromKey('', now), null);
});

test('P0-1：FAB 传入月历选中日期，新增页支持自选日期与云端回填', () => {
  const today = read('app/(tabs)/today/index.tsx');
  assert.match(today, /params:\s*\{\s*date:\s*dateKey\(selectedDate\)/);
  const form = read('app/appointment/new.tsx');
  assert.match(form, /dateOffsetFromKey\(String\(params\.date/);
  assert.match(form, /label="自选日期"/);
  assert.match(form, /mode:\s*'date'/);
  assert.match(form, /setDateOffset\(Math\.round\(\(startOfDay\(parsed\.startAt\)/);
});

test('P0-2：备份 v3 导出、v1/v2/v3 兼容与未知列过滤', () => {
  assert.equal(BACKUP_FORMAT_VERSION, 3);
  const legacy = {
    schemaVersion: 1,
    exportedAt: 1700000000000,
    tables: {
      customers: [{ id: 'c1', name: '张姐', route_seq: 9, extra: 'drop' }],
      service_types: [], appointments: [], service_visits: [], meta: [],
    },
  };
  const parsed = parseBackup(JSON.stringify(legacy));
  assert.equal(parsed.ok, true);
  const clean = sanitizeBackupRows(parsed.data.tables);
  assert.deepEqual(clean.customers, [{ id: 'c1', name: '张姐' }]);
  assert.match(describeBackup(parsed.data), /v1/);

  const current = parseBackup(createBackup({ customers: [{ id: 'c1', name: '李姐' }] }));
  assert.equal(current.ok, true);
  assert.equal(current.data.schemaVersion, 3);
  assert.equal(parseBackup(createBackup({}, 99)).ok, false);
  assert.equal(parseBackup('{broken').ok, false);
});

test('P0-2：TABLE_COLUMNS 白名单与建表语句列逐一对应', () => {
  for (const name of TABLE_NAMES) {
    const m = new RegExp(`CREATE TABLE IF NOT EXISTS ${name} \\(([\\s\\S]*?)\\);`).exec(SCHEMA_SQL);
    assert.ok(m, `缺少建表语句 ${name}`);
    const columns = m[1].split('\n').map((l) => l.trim().split(/\s+/)[0]).filter(Boolean);
    assert.deepEqual([...TABLE_COLUMNS[name]], columns, `${name} 白名单与建表语句不一致`);
  }
});

test('P0-2：备份页支持系统分享、文件选择与导入前安全快照', () => {
  const page = read('app/backup/index.tsx');
  assert.match(page, /Sharing\.shareAsync/);
  assert.match(page, /DocumentPicker\.getDocumentAsync/);
  assert.match(page, /backup-before-import/);
  assert.match(page, /sanitizeBackupRows/);
});

/** 支持冲突查询的内存 SQLite 替身。 */
class ConflictDB {
  constructor() {
    this.customers = [];
    this.appointments = [];
    this.visits = [];
  }

  async withTransactionAsync(cb) { return cb(); }
  async execAsync() {}

  async getFirstAsync(sql, ...params) {
    if (sql.includes('SELECT * FROM appointments WHERE id = ?')) {
      return this.appointments.find((a) => a.id === params[0]) ?? null;
    }
    if (sql.includes('SELECT * FROM service_visits WHERE id = ?')) {
      return this.visits.find((v) => v.id === params[0]) ?? null;
    }
    if (sql.includes('SELECT COUNT(*) AS n FROM service_visits WHERE appointment_id')) {
      return { n: this.visits.filter((v) => v.appointment_id === params[0] && v.status === 'planned').length };
    }
    return null;
  }

  async getAllAsync(sql, ...params) {
    if (/FROM service_visits v\s+JOIN appointments a/.test(sql)) {
      const [from, to, exclude] = params;
      return this.visits
        .filter((v) => v.scheduled_at >= from && v.scheduled_at <= to && (exclude == null || v.appointment_id !== exclude))
        .map((v) => {
          const a = this.appointments.find((item) => item.id === v.appointment_id);
          const c = this.customers.find((item) => item.id === a?.customer_id);
          return {
            visit_id: v.id, appointment_id: v.appointment_id, scheduled_at: v.scheduled_at,
            status: a?.status ?? 'planned', customer_name: c?.name ?? '', service_type_name: a?.service_type_name ?? '',
          };
        });
    }
    if (sql.includes('FROM service_visits WHERE appointment_id')) {
      return this.visits.filter((v) => v.appointment_id === params[0]);
    }
    return [];
  }

  async runAsync(sql, ...params) {
    if (sql.startsWith('INSERT INTO appointments')) {
      this.appointments.push({
        id: params[0], customer_id: params[1], service_type_id: params[2], service_type_name: params[3],
        mode: params[4], start_at: params[5], end_at: params[6], plan_count: params[7], used_count: 0,
        price_cents: params[8], status: 'planned', pay_status: 'not_due', note: params[9],
      });
    } else if (sql.startsWith('INSERT INTO service_visits')) {
      this.visits.push({
        id: params[0], appointment_id: params[1], visit_seq: params[2], scheduled_at: params[3], status: 'planned',
      });
    } else if (sql.includes('UPDATE service_visits SET visit_seq=')) {
      // updateAppointment 的保留记录重排（测试仅关注拦截）
    } else if (sql.startsWith('DELETE FROM service_visits WHERE id = ?')) {
      this.visits = this.visits.filter((v) => v.id !== params[0]);
    } else if (sql.startsWith('UPDATE appointments SET')) {
      const a = this.appointments.find((item) => item.id === params[params.length - 1]);
      if (a) Object.assign(a, { start_at: params[3], mode: params[2], plan_count: params[5] });
    }
    return { changes: 1 };
  }
}

test('P0-3：±30 分钟撞单判定边界、去重与已取消排除', () => {
  assert.equal(CONFLICT_WINDOW_MIN, 30);
  const t = new Date(2027, 0, 5, 9, 0).getTime();
  const existing = [
    { visit_id: 'v1', appointment_id: 'a1', scheduled_at: t + 29 * 60_000, status: 'planned', customer_name: '张姐', service_type_name: '输液' },
    { visit_id: 'v2', appointment_id: 'a2', scheduled_at: t + 31 * 60_000, status: 'planned', customer_name: '李哥', service_type_name: '换药' },
    { visit_id: 'v3', appointment_id: 'a3', scheduled_at: t, status: 'planned', customer_name: '王姨', service_type_name: '输液' },
    { visit_id: 'v4', appointment_id: 'a4', scheduled_at: t + 5 * 60_000, status: 'cancelled', customer_name: '已取消', service_type_name: '输液' },
  ];
  const conflicts = findVisitConflicts([t], existing);
  assert.deepEqual(conflicts.map((c) => c.visitId), ['v1', 'v3']);
  assert.deepEqual(findVisitConflicts([t + 60 * 60_000], existing).map((c) => c.visitId), ['v2']);
  assert.match(formatVisitConflicts(conflicts), /张姐/);
  assert.doesNotMatch(formatVisitConflicts(conflicts), /已取消/);
});

test('P0-3：新建预约撞单被阻断，仅提醒模式放行；修改时排除自身', async () => {
  const db = new ConflictDB();
  db.customers.push({ id: 'c1', name: '张姐' }, { id: 'c2', name: '李哥' });
  const firstAt = new Date(2027, 0, 5, 9, 0).getTime();
  const firstId = await createAppointment(db, {
    customer_id: 'c1', service_type_name: '输液', mode: 'multi',
    start_at: firstAt, plan_count: 3, price_cents: 1500,
  });

  const secondAt = new Date(2027, 0, 6, 9, 10).getTime();
  await assert.rejects(
    () => createAppointment(db, {
      customer_id: 'c2', service_type_name: '换药', mode: 'single',
      start_at: secondAt, plan_count: 1, price_cents: 1500,
    }),
    (err) => err instanceof AppointmentConflictError && /张姐/.test(err.message),
  );
  assert.equal(db.appointments.length, 1, '撞单时事务不应写入预约');

  await createAppointment(db, {
    customer_id: 'c2', service_type_name: '换药', mode: 'single',
    start_at: secondAt, plan_count: 1, price_cents: 1500,
  }, { conflictMode: 'warn' });
  assert.equal(db.appointments.length, 2, '仅提醒模式应放行');

  // 修改第一笔预约的日期/时间但不与自身冲突时，能正常保存
  const safeAt = new Date(2027, 0, 20, 9, 0).getTime();
  await updateAppointment(db, firstId, { startAt: safeAt });
  assert.equal(db.appointments.find((a) => a.id === firstId).start_at, safeAt);
});

test('P0-4：设置页版本号取自 app.json，云端 AI 文案同步腾讯云且可切换冲突模式', () => {
  const settings = read('app/(tabs)/settings/index.tsx');
  assert.match(settings, /Constants\.expoConfig\?\.version/);
  assert.doesNotMatch(settings, /v1\.4\.0|workers\.dev|Cloudflare Workers/);
  assert.match(settings, /app\.tencentyun\.com/);
  assert.match(settings, /腾讯云 SCF Web 函数/);
  assert.match(settings, /严格拦截/);
  assert.match(settings, /仅提醒/);
  const store = read('src/store/settings.ts');
  assert.match(store, /conflictMode:\s*ConflictMode/);
  assert.match(store, /KEY_CONFLICT/);
});
