import test from 'node:test';
import assert from 'node:assert/strict';
import { DATE_CHIPS, TIME_CHIPS, PLAN_MIN, PLAN_MAX, PLAN_DEFAULT } from '../src/domain/options.ts';
import { ensureSeedData, DEFAULT_TYPES, DEFAULT_PRICE_CENTS } from '../src/db/seed.ts';
import { parseQuickText } from '../src/domain/parser.ts';

test('记预约静态选项：日期三天、快捷时间 6/12/17、天数 2-14 默认 3', () => {
  assert.deepEqual([...DATE_CHIPS], ['今天', '明天', '后天']);
  assert.deepEqual(TIME_CHIPS.map((t) => t.label), ['6:00', '12:00', '17:00']);
  assert.deepEqual(TIME_CHIPS.map((t) => t.hour), [6, 12, 17]);
  assert.equal(PLAN_MIN, 2);
  assert.equal(PLAN_MAX, 14);
  assert.equal(PLAN_DEFAULT, 3);
});

class FakeDB {
  constructor(rows) {
    this.rows = rows;
    this.updates = [];
  }
  async getFirstAsync(sql, ...params) {
    if (sql.includes('COUNT(*) AS n') && sql.includes('service_types')) {
      if (sql.includes('WHERE name = ?')) {
        const name = params[0];
        return { n: this.rows.filter((r) => r.name === name).length };
      }
      return { n: this.rows.length };
    }
    return null;
  }
  async runAsync(sql, ...params) {
    if (sql.startsWith('INSERT INTO service_types')) {
      this.rows.push({ name: params[1], price: params[2], duration: params[3] });
    } else if (sql.startsWith('UPDATE service_types')) {
      const to = params[0];
      const from = params[2];
      const row = this.rows.find((r) => r.name === from);
      if (row) { row.name = to; }
      this.updates.push([from, to]);
    }
  }
}

test('默认服务类型仅输液/换药两项，默认价 15 元', () => {
  assert.deepEqual(DEFAULT_TYPES.map((t) => t.name), ['输液', '换药']);
  assert.ok(DEFAULT_TYPES.every((t) => t.price === 1500));
  assert.equal(DEFAULT_PRICE_CENTS, 1500);
});

test('首次安装预置两项：输液、换药，默认 15 元', async () => {
  const db = new FakeDB([]);
  await ensureSeedData(db);
  assert.deepEqual(db.rows.map((r) => r.name), ['输液', '换药']);
  assert.deepEqual(db.rows.map((r) => r.price), [1500, 1500]);
});

test('旧版数据升级迁移：理疗→输液，居家护理→护理，不删除行', async () => {
  const db = new FakeDB([
    { name: '换药', price: 8000, duration: 30 },
    { name: '理疗', price: 12000, duration: 60 },
    { name: '居家护理', price: 10000, duration: 60 },
  ]);
  await ensureSeedData(db);
  assert.deepEqual(db.rows.map((r) => r.name), ['换药', '输液', '护理']);
  assert.equal(db.rows.length, 3);
  assert.deepEqual(db.updates.sort(), [['理疗', '输液'], ['居家护理', '护理']].sort());
});

test('已是新默认项时不再重复迁移', async () => {
  const db = new FakeDB([
    { name: '输液', price: 1500, duration: 60 },
    { name: '换药', price: 1500, duration: 30 },
  ]);
  await ensureSeedData(db);
  assert.deepEqual(db.updates, []);
});

test('智能填充可识别输液服务词', () => {
  const parsed = parseQuickText('张姐 明天上午九点 望京SOHO 输液两小时', new Date(2026, 11, 21, 8).getTime());
  assert.equal(parsed.serviceHint, '输液');
  assert.equal(parsed.name, '张姐');
});
