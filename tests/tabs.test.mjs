import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { getTabIconName, resolveTabKey, TAB_ORDER } from '../src/domain/tabIcons.ts';

const require = createRequire(import.meta.url);
const glyphMap = require('@expo/vector-icons/build/vendor/react-native-vector-icons/glyphmaps/Ionicons.json');
const { getRoutes } = require('expo-router/build/getRoutes');
const { getReactNavigationConfig } = require('expo-router/build/getReactNavigationConfig');

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const appDir = path.join(rootDir, 'app');

function collectFiles(dir) {
  const result = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) result.push(...collectFiles(full));
    else if (/\.tsx?$/.test(entry.name)) result.push(full);
  }
  return result;
}

function getTabRouteNames() {
  const keys = collectFiles(appDir).map((file) =>
    './' + path.relative(appDir, file).replace(/\\/g, '/'),
  );
  const contextModule = () => ({ default: () => null });
  contextModule.keys = () => keys;
  const config = getReactNavigationConfig(getRoutes(contextModule, { platform: 'android' }));
  return Object.keys(config.screens['(tabs)'].screens);
}

test('Expo Router 生成的 Tab 路由名均能解析到对应模块且图标各不相同', () => {
  const routeNames = getTabRouteNames();
  assert.equal(routeNames.length, 4, '应恰好有 4 个底部 Tab 路由');
  const activeIcons = routeNames.map((name) => {
    const key = resolveTabKey(name);
    assert.ok(key, `路由名 ${name} 无法解析为已知 Tab`);
    return getTabIconName(name, true);
  });
  const inactiveIcons = routeNames.map((name) => getTabIconName(name, false));
  assert.equal(new Set(activeIcons).size, 4, `选中态图标不能重复: ${activeIcons.join(', ')}`);
  assert.equal(new Set(inactiveIcons).size, 4, `未选中态图标不能重复: ${inactiveIcons.join(', ')}`);
  for (const icon of [...activeIcons, ...inactiveIcons]) {
    assert.ok(icon in glyphMap, `Ionicons 中不存在图标 ${icon}`);
  }
});

test('四个 Tab 图标与文字语义匹配且短名/带 index 名解析一致', () => {
  const expected = {
    today: ['calendar', 'calendar-outline'],
    customers: ['people', 'people-outline'],
    stats: ['bar-chart', 'bar-chart-outline'],
    settings: ['settings', 'settings-outline'],
  };
  for (const key of TAB_ORDER) {
    assert.deepEqual(
      [getTabIconName(key, true), getTabIconName(key, false)],
      expected[key],
      `${key} 图标不匹配`,
    );
    assert.deepEqual(
      [getTabIconName(`${key}/index`, true), getTabIconName(`${key}/index`, false)],
      expected[key],
      `${key}/index 图标不匹配`,
    );
  }
});
