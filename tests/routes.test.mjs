import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { getRoutes } = require('expo-router/build/getRoutes');
const { getReactNavigationConfig } = require('expo-router/build/getReactNavigationConfig');
const { getStateFromPath } = require('expo-router/build/fork/getStateFromPath');

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../app');

function collectFiles(dir) {
  const result = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) result.push(...collectFiles(full));
    else if (/\.tsx?$/.test(entry.name)) result.push(full);
  }
  return result;
}

function getLinkingConfig() {
  const keys = collectFiles(appDir).map((file) =>
    './' + path.relative(appDir, file).replace(/\\/g, '/'),
  );
  const contextModule = () => ({ default: () => null });
  contextModule.keys = () => keys;
  return getReactNavigationConfig(getRoutes(contextModule, { platform: 'android' }));
}

function findFocusedRouteName(state) {
  if (!state?.routes?.length) return undefined;
  const focused = state.routes[state.index ?? state.routes.length - 1];
  return focused.state ? findFocusedRouteName(focused.state) : focused.name;
}

test('应用内所有字面量路由跳转都能匹配到有效页面', () => {
  const config = getLinkingConfig();
  const hrefs = [];
  for (const file of collectFiles(appDir)) {
    const source = fs.readFileSync(file, 'utf8');
    const regex = /(?:router\.(?:push|replace|navigate)\(|<Redirect\s+href=)['"`](\/[^'"`$]+)['"`]/g;
    for (const match of source.matchAll(regex)) {
      hrefs.push({ file: path.relative(appDir, file), href: match[1] });
    }
  }
  assert.ok(hrefs.length > 0, '应至少扫描到一条路由跳转');
  for (const { file, href } of hrefs) {
    const state = getStateFromPath(href, config);
    const routeName = findFocusedRouteName(state);
    assert.ok(
      state && routeName && routeName !== '+not-found',
      `${file} 中的路由 "${href}" 无法匹配有效页面（解析为 ${routeName ?? 'undefined'}）`,
    );
  }
});
