import test from 'node:test';
import assert from 'node:assert/strict';
import { createBackup, parseBackup } from '../src/domain/backup.ts';
import { TABLE_NAMES } from '../src/db/schema.ts';

test('导出再导入完全一致', () => {
  const tables = Object.fromEntries(TABLE_NAMES.map((name) => [name, [{ id: `${name}-1`, name: '测试' }]]));
  const json = createBackup(tables, 1, 12345);
  const result = parseBackup(json);
  assert.equal(result.ok, true);
  assert.equal(result.data.exportedAt, 12345);
  assert.deepEqual(result.data.tables.customers, [{ id: 'customers-1', name: '测试' }]);
  assert.equal(result.data.tables.meta.length, 1);
});

test('空表也能补全为五张表', () => {
  const result = parseBackup(createBackup({}, 1));
  assert.equal(result.ok, true);
  for (const name of TABLE_NAMES) assert.deepEqual(result.data.tables[name], []);
});

test('损坏 JSON 给出明确错误', () => {
  const result = parseBackup('{ broken');
  assert.equal(result.ok, false);
  assert.match(result.error, /合法的 JSON/);
});

test('版本不兼容拒绝导入', () => {
  const result = parseBackup(createBackup({}, 99));
  assert.equal(result.ok, false);
  assert.match(result.error, /不支持的备份版本/);
});

test('缺少数据表拒绝导入', () => {
  const payload = { schemaVersion: 1, exportedAt: 1, tables: { customers: [] } };
  const result = parseBackup(JSON.stringify(payload));
  assert.equal(result.ok, false);
  assert.match(result.error, /缺少数据表/);
});
