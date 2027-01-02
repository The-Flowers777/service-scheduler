import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { mergeCalendarMarks } from '../src/domain/calendarMarks.ts';
import { computeReminderTriggers, REMINDER_MORNING_HOUR } from '../src/domain/reminders.ts';
import { TRASH_RETENTION_DAYS, isWithinTrashWindow, trashRemainingDays } from '../src/domain/trash.ts';
import { computeStats, monthKey } from '../src/domain/stats.ts';
import { aiErrorText } from '../src/domain/ai.ts';
import { BACKUP_FORMAT_VERSION, createBackup, parseBackup } from '../src/domain/backup.ts';
import { SCHEMA_SQL, TABLE_COLUMNS, TABLE_NAMES } from '../src/db/schema.ts';
import { MIGRATIONS, SCHEMA_VERSION } from '../src/db/migrations.ts';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(rootDir, rel), 'utf8');
const at = (y, m, d, h = 9, min = 0) => new Date(y, m, d, h, min).getTime();

test('P2-12：月历打点按 待收款 > 待服务 > 已完成 合并，已取消不计', () => {
  const marks = mergeCalendarMarks([
    { dateKey: '2027-01-05', status: 'done', payStatus: 'paid' },
    { dateKey: '2027-01-05', status: 'cancelled', payStatus: 'not_due' },
    { dateKey: '2027-01-06', status: 'planned', payStatus: 'not_due' },
    { dateKey: '2027-01-06', status: 'done', payStatus: 'due', visitStatus: 'done' },
    { dateKey: '2027-01-07', status: 'planned', payStatus: 'not_due', visitStatus: 'planned' },
    { dateKey: '2027-01-07', status: 'done', payStatus: 'paid', visitStatus: 'done' },
  ]);
  assert.equal(marks['2027-01-05'], 'done');
  assert.equal(marks['2027-01-06'], 'due');
  assert.equal(marks['2027-01-07'], 'todo');
  // 已取消单独一天不产生打点
  assert.equal(mergeCalendarMarks([{ dateKey: '2027-01-08', status: 'cancelled', payStatus: 'not_due' }])['2027-01-08'], undefined);
});

test('P1-7：本地提醒时间点计算（早间 + 提前 1 小时、去重、跳过过期与过早上门）', () => {
  const now = at(2027, 0, 2, 10, 0);
  const triggers = computeReminderTriggers({
    now,
    visits: [
      { id: 'v1', scheduled_at: at(2027, 0, 3, 9, 0), status: 'planned', customer_name: '张姐', service_type_name: '输液' },
      { id: 'v2', scheduled_at: at(2027, 0, 3, 6, 0), status: 'planned', customer_name: '李哥', service_type_name: '换药' },
      { id: 'v3', scheduled_at: at(2027, 0, 1, 9, 0), status: 'planned', customer_name: '过期', service_type_name: '输液' },
      { id: 'v4', scheduled_at: at(2027, 0, 3, 14, 0), status: 'done', customer_name: '已完成', service_type_name: '输液' },
    ],
  });
  assert.deepEqual(triggers.map((t) => t.identifier), ['visit-v2-lead', 'visit-v1-morning']);
  // 6 点上门：早上 8 点晚于上门，只保留提前 1 小时（5:00）
  assert.equal(triggers[0].ts, at(2027, 0, 3, 5, 0));
  // 9 点上门：8:00 早间与提前 1 小时重合，只保留 morning
  assert.equal(triggers[1].ts, at(2027, 0, 3, REMINDER_MORNING_HOUR, 0));
  assert.match(triggers[1].title, /张姐/);
  assert.match(triggers[1].body, /输液/);
});

test('P1-7：当天已过早间时间但上门前 1 小时未过时仅排提前提醒', () => {
  const now = at(2027, 0, 3, 10, 0);
  const triggers = computeReminderTriggers({
    now,
    visits: [{ id: 'v9', scheduled_at: at(2027, 0, 3, 14, 0), status: 'planned', customer_name: '王姨', service_type_name: '换药' }],
  });
  assert.deepEqual(triggers.map((t) => t.identifier), ['visit-v9-lead']);
  assert.equal(triggers[0].ts, at(2027, 0, 3, 13, 0));
});

test('P1-9：软删除迁移 v3、备份 v3 与 7 天回收站窗口', () => {
  assert.equal(SCHEMA_VERSION, 3);
  assert.equal(BACKUP_FORMAT_VERSION, 3);
  assert.ok(MIGRATIONS.some((m) => m.version === 3 && m.name === 'soft_delete'));
  for (const name of TABLE_NAMES) {
    const m = new RegExp(`CREATE TABLE IF NOT EXISTS ${name} \\(([\\s\\S]*?)\\);`).exec(SCHEMA_SQL);
    const columns = m[1].split('\n').map((l) => l.trim().split(/\s+/)[0]).filter(Boolean);
    assert.deepEqual([...TABLE_COLUMNS[name]], columns);
  }
  for (const table of ['appointments', 'service_visits']) {
    assert.ok(TABLE_COLUMNS[table].includes('deleted_at'), `${table} 缺少 deleted_at`);
    assert.match(SCHEMA_SQL, new RegExp(`CREATE INDEX IF NOT EXISTS idx_${table === 'appointments' ? 'appt' : 'visit'}_deleted`));
  }
  const now = at(2027, 0, 10, 12);
  assert.equal(TRASH_RETENTION_DAYS, 7);
  assert.equal(isWithinTrashWindow(now - 3 * 86_400_000, now), true);
  assert.equal(isWithinTrashWindow(now - 8 * 86_400_000, now), false);
  assert.equal(trashRemainingDays(now - 2 * 86_400_000, now), 5);
  // v1/v2 历史备份仍可导入且不引入未知列
  const legacy = { schemaVersion: 2, exportedAt: now, tables: Object.fromEntries(TABLE_NAMES.map((n) => [n, []])) };
  assert.equal(parseBackup(JSON.stringify(legacy)).ok, true);
  assert.equal(parseBackup(createBackup({}, 1)).ok, true);
});

test('P1-8/P2-14：统计新增按客户排行与月度趋势，口径与原有一致', () => {
  const rows = [
    { service_type_name: '输液', customer_name: '张姐', start_at: at(2027, 0, 3, 9), price_cents: 1500, plan_count: 1, pay_status: 'paid', paid_cents: 1500 },
    { service_type_name: '换药', customer_name: '张姐', start_at: at(2027, 0, 5, 9), price_cents: 1500, plan_count: 2, pay_status: 'due', paid_cents: null },
    { service_type_name: '输液', customer_name: '李哥', start_at: at(2027, 1, 1, 9), price_cents: 1500, plan_count: 3, pay_status: 'not_due', paid_cents: null },
  ];
  const s = computeStats(rows);
  assert.equal(s.paidCents, 1500);
  assert.equal(s.dueCents, 3000);
  assert.equal(s.notDueCents, 4500);
  assert.deepEqual(s.byCustomer.map((c) => c.name), ['张姐', '李哥']);
  assert.equal(s.byCustomer[0].count, 2);
  assert.deepEqual(s.monthly.map((m) => m.month), ['2027-01', '2027-02']);
  assert.equal(monthKey(at(2027, 1, 1, 9)), '2027-02');
  const agg = read('src/dao/stats.ts');
  assert.match(agg, /a\.deleted_at IS NULL/);
  assert.match(agg, /GROUP BY c\.id, c\.name/);
  assert.match(agg, /strftime\('%Y-%m'/);
});

test('P2-13：AI 错误按具体错误码提示，语音失败不误报本地规则填充', () => {
  assert.match(aiErrorText(new Error('ASR_NOT_CONFIGURED')), /BAIDU_API_KEY/);
  assert.match(aiErrorText(new Error('LLM_NOT_CONFIGURED')), /LLM_API_KEY/);
  assert.match(aiErrorText(new Error('ASR_TOKEN_FAILED')), /百度语音鉴权失败/);
  assert.match(aiErrorText(new Error('AI_HTTP_504')), /30 秒/);
  assert.match(aiErrorText(new Error('AI_HTTP_503')), /未配置/);
  assert.match(aiErrorText(new Error('AI_HTTP_500')), /HTTP 500/);
  const asrText = aiErrorText(new Error('AI_NETWORK'), 'asr');
  assert.match(asrText, /手输/);
  assert.doesNotMatch(asrText, /已改用本地规则填充/);
});

test('P1/P2：页面改动均落地（拨号、快捷预约、完成、统计、提醒、回收站、待办过滤）', () => {
  const ui = read('src/components/ui.tsx');
  assert.match(ui, /export async function callPhone/);
  assert.match(ui, /export function PhoneLink/);
  assert.match(ui, /export function Fab/);

  assert.match(read('app/appointment/[id].tsx'), /PhoneLink/);
  assert.match(read('app/customer/[id].tsx'), /给该客户记预约/);
  assert.match(read('app/appointment/new.tsx'), /params\.customerId/);
  assert.match(read('app/(tabs)/customers/index.tsx'), /<Fab/);
  assert.match(read('app/(tabs)/today/index.tsx'), /<Fab/);
  assert.match(read('app/(tabs)/today/index.tsx'), /completeVisit\(db, visit\.id\)/);
  assert.match(read('app/(tabs)/today/index.tsx'), /仅看待办/);
  assert.match(read('app/(tabs)/today/index.tsx'), /dayTones=/);
  assert.match(read('app/(tabs)/stats/index.tsx'), /aggregateStats\(db/);
  assert.match(read('app/(tabs)/stats/index.tsx'), /按客户排行/);
  assert.match(read('app/(tabs)/stats/index.tsx'), /月度趋势/);
  assert.match(read('app/(tabs)/settings/index.tsx'), /上门提醒/);
  assert.match(read('app/(tabs)/settings/index.tsx'), /\/trash/);
  assert.match(read('app/_layout.tsx'), /ReminderSync/);
  assert.match(read('app/_layout.tsx'), /trash\/index/);
  assert.match(read('src/services/notifications.ts'), /scheduleNotificationAsync/);
  assert.match(read('src/dao/trash.ts'), /restoreAppointment/);
});
