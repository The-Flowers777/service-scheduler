/**
 * 设计系统 v1.4：深蓝 × 青瓷 × 琥珀 的层次化配色 + 字号档位。
 *
 * 所有颜色与字号只在此文件定义，页面通过 useAppTheme() 取当前主题再取色，
 * 保证「主题切换后界面元素保持一致」。纯数据，便于单测。
 */

export type ThemeMode = 'light' | 'dark' | 'system';
export type FontSizeKey = 'small' | 'normal' | 'large' | 'xlarge';

export interface Palette {
  bg: string;
  surface: string;
  surfaceAlt: string;
  border: string;
  text: string;
  muted: string;
  primary: string;
  primaryEnd: string; // 主色渐变的终点（按钮 / FAB）
  primarySoft: string;
  onPrimary: string;
  accent: string; // 青瓷绿：次强调、打点、图表
  accentSoft: string;
  gold: string; // 琥珀：待收款 / 高亮标记
  goldSoft: string;
  success: string;
  successSoft: string;
  warning: string;
  warningSoft: string;
  danger: string;
  dangerSoft: string;
  doneBg: string; // 已完成记录的柔和底色（与未完成区分）
  doneBorder: string;
  doneText: string;
  heroFrom: string; // 头图 / 统计主卡渐变
  heroTo: string;
  shadow: string; // 卡片投影色（按主题区分）
}

/** 浅色主题：瓷白底 + 深海蓝主色 + 青瓷点缀，克制而有层次 */
export const lightPalette: Palette = {
  bg: '#F3F6FB',
  surface: '#FFFFFF',
  surfaceAlt: '#EDF2F9',
  border: '#DEE6F1',
  text: '#14223D',
  muted: '#657695',
  primary: '#1B4C8E',
  primaryEnd: '#0C7D71',
  primarySoft: '#E2ECF9',
  onPrimary: '#FFFFFF',
  accent: '#0C7D71',
  accentSoft: '#DDF3EE',
  gold: '#C88A2E',
  goldSoft: '#FBF0DB',
  success: '#128267',
  successSoft: '#DCF3EA',
  warning: '#C17A16',
  warningSoft: '#FDF0D9',
  danger: '#D44B4B',
  dangerSoft: '#FCE7E7',
  doneBg: '#EAF6F1',
  doneBorder: '#BFE3D6',
  doneText: '#427A68',
  heroFrom: '#163D73',
  heroTo: '#0D726B',
  shadow: '#1B2E52',
};

/** 深色主题：午夜蓝底 + 亮蓝与青瓷高光，夜间查看柔和清晰 */
export const darkPalette: Palette = {
  bg: '#0B1222',
  surface: '#141E34',
  surfaceAlt: '#1D2A44',
  border: '#2B3A59',
  text: '#EDF3FC',
  muted: '#97A9C6',
  primary: '#5D9CFF',
  primaryEnd: '#2CC7B2',
  primarySoft: '#1E3459',
  onPrimary: '#FFFFFF',
  accent: '#3BD0B8',
  accentSoft: '#153D3B',
  gold: '#F0B960',
  goldSoft: '#3B2F1E',
  success: '#3FCB8A',
  successSoft: '#14372C',
  warning: '#F0B44A',
  warningSoft: '#3D3020',
  danger: '#F06A6A',
  dangerSoft: '#402326',
  doneBg: '#122D28',
  doneBorder: '#27584D',
  doneText: '#8FD0BC',
  heroFrom: '#153463',
  heroTo: '#0E635F',
  shadow: '#000000',
};

/** 字号档位：倍率作用于全部界面文字，Keep 一致性 */
export const FONT_SCALES: Record<FontSizeKey, number> = {
  small: 0.88,
  normal: 1,
  large: 1.15,
  xlarge: 1.32,
};

export const FONT_SIZE_OPTIONS: { key: FontSizeKey; label: string; scale: number }[] = [
  { key: 'small', label: '小', scale: FONT_SCALES.small },
  { key: 'normal', label: '标准', scale: FONT_SCALES.normal },
  { key: 'large', label: '大', scale: FONT_SCALES.large },
  { key: 'xlarge', label: '特大', scale: FONT_SCALES.xlarge },
];

export const THEME_MODE_OPTIONS: { key: ThemeMode; label: string }[] = [
  { key: 'light', label: '浅色' },
  { key: 'dark', label: '深色' },
  { key: 'system', label: '跟随系统' },
];

/** 图表 / 服务类型色带，按索引循环取色 */
export function seriesColor(c: Palette, index: number): string {
  const list = [c.primary, c.accent, c.gold, c.success, c.warning];
  return list[Math.abs(index) % list.length];
}

/** 根据模式与系统配色解析出最终主题（纯函数，可单测） */
export function resolvePalette(mode: ThemeMode, systemIsDark: boolean): Palette {
  if (mode === 'light') return lightPalette;
  if (mode === 'dark') return darkPalette;
  return systemIsDark ? darkPalette : lightPalette;
}

/** 应用字号倍率（纯函数，可单测）：四舍五入到 0.5，避免半像素模糊 */
export function scaleFont(size: number, fontSizeKey: FontSizeKey): number {
  const scale = FONT_SCALES[fontSizeKey] ?? 1;
  return Math.round(size * scale * 2) / 2;
}

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
};

export const radius = {
  sm: 8,
  md: 14,
  lg: 18,
};

/** 兼容旧导入：默认深色（页面应改用 useAppTheme() 以支持切换） */
export const colors: Palette = darkPalette;
