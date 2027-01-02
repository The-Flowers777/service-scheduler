import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MIGRATIONS, SCHEMA_VERSION } from '../src/db/migrations.ts';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function collectFiles(dir) {
  const result = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) result.push(...collectFiles(full));
    else if (/\.tsx?$/.test(entry.name)) result.push(full);
  }
  return result;
}

function read(rel) {
  return fs.readFileSync(path.join(rootDir, rel), 'utf8');
}

test('全 App 界面与 DAO 不再出现路线/路线序号字段', () => {
  const files = [...collectFiles(path.join(rootDir, 'app')), ...collectFiles(path.join(rootDir, 'src'))]
    .filter((file) => !file.endsWith(path.join('src', 'db', 'migrations.ts')));
  for (const file of files) {
    const content = fs.readFileSync(file, 'utf8');
    assert.ok(!/route_seq|路线序号|路线/.test(content), `${path.relative(rootDir, file)} 仍包含路线字段`);
  }
});

test('v2 迁移清理旧库路线序号列，新库无该列时安全跳过', async () => {
  assert.equal(SCHEMA_VERSION, 3);
  const migration = MIGRATIONS.find((m) => m.version === 2);
  assert.ok(migration?.run, '应提供 v2 迁移');

  // 旧库：含 route_seq
  const legacySql = [];
  const legacyDb = {
    async getAllAsync(sql) {
      assert.equal(sql, 'PRAGMA table_info(customers);');
      return [{ name: 'id' }, { name: 'route_seq' }, { name: 'name' }];
    },
    async execAsync(sql) { legacySql.push(sql); },
  };
  await migration.run(legacyDb);
  assert.ok(legacySql.includes('DROP INDEX IF EXISTS idx_customers_route;'));
  assert.ok(legacySql.includes('ALTER TABLE customers DROP COLUMN route_seq;'));

  // 新库：不含 route_seq
  const freshSql = [];
  const freshDb = {
    async getAllAsync() { return [{ name: 'id' }, { name: 'name' }]; },
    async execAsync(sql) { freshSql.push(sql); },
  };
  await migration.run(freshDb);
  assert.equal(freshSql.length, 0, '新库不应执行删列语句');
});

test('所有文本框统一垂直居中且消除 Android 字体额外上下留白', () => {
  const ui = read('src/components/ui.tsx');
  const textInputPos = ui.indexOf('<TextInput');
  assert.ok(textInputPos > 0, 'App 文本框集中在 Field 组件');
  const block = ui.slice(textInputPos, textInputPos + 900);
  assert.ok(block.includes("textAlignVertical: 'center'"));
  assert.ok(block.includes('includeFontPadding: false'));
  assert.ok(block.includes('lineHeight:'));
  assert.ok(block.includes('paddingVertical:'));
  assert.equal((ui.match(/<TextInput/g) ?? []).length, 1, '所有页面均应复用 Field，无遗漏的独立文本框');
});

test('底部 Tab 安全区高度动态计算，避免文字贴近屏幕边缘', () => {
  const layout = read('app/(tabs)/_layout.tsx');
  assert.ok(layout.includes('useSafeAreaInsets()'));
  assert.ok(layout.includes('Math.max(insets.bottom'));
  assert.ok(layout.includes('height: TAB_BAR_CONTENT_HEIGHT + bottomPad'));
  assert.ok(layout.includes('paddingBottom: bottomPad'));
  assert.ok(!layout.includes('height: 64'), '不应使用固定 64 高度覆盖安全区');
});
