import test from 'node:test';
import assert from 'node:assert/strict';
import {
  lightPalette, darkPalette, resolvePalette, scaleFont, FONT_SCALES, FONT_SIZE_OPTIONS, THEME_MODE_OPTIONS,
} from '../src/theme.ts';

test('主题解析：显式浅色/深色独立于系统，跟随系统按 systemIsDark 切换', () => {
  assert.equal(resolvePalette('light', true), lightPalette);
  assert.equal(resolvePalette('dark', false), darkPalette);
  assert.equal(resolvePalette('system', true), darkPalette);
  assert.equal(resolvePalette('system', false), lightPalette);
});

test('两套主题色板字段齐全且明暗不同', () => {
  const keys = ['bg', 'surface', 'surfaceAlt', 'border', 'text', 'muted', 'primary', 'primarySoft', 'onPrimary', 'success', 'warning', 'danger'];
  for (const k of keys) {
    assert.ok(lightPalette[k], `lightPalette.${k} 缺失`);
    assert.ok(darkPalette[k], `darkPalette.${k} 缺失`);
  }
  assert.notEqual(lightPalette.bg, darkPalette.bg);
  assert.notEqual(lightPalette.text, darkPalette.text);
});

test('字号缩放：标准档保持原值，各档单调递增且四舍五入到 0.5', () => {
  assert.equal(scaleFont(16, 'normal'), 16);
  assert.equal(scaleFont(16, 'small'), 14);
  assert.equal(scaleFont(16, 'large'), 18.5);
  assert.equal(scaleFont(16, 'xlarge'), 21);
  const sizes = ['small', 'normal', 'large', 'xlarge'].map((k) => scaleFont(16, k));
  for (let i = 1; i < sizes.length; i += 1) assert.ok(sizes[i] > sizes[i - 1]);
  assert.equal(FONT_SCALES.small < 1 && FONT_SCALES.xlarge > 1, true);
  assert.equal(FONT_SIZE_OPTIONS.length, 4);
  assert.equal(THEME_MODE_OPTIONS.length, 3);
});
