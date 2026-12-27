/**
 * 设计系统：深浅双主题配色 + 字号档位。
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
  primarySoft: string; // 主色的低对比背景，用于选中态/按钮底
  onPrimary: string; // 主色背景上的前景文字
  success: string;
  warning: string;
  danger: string;
  doneBg: string; // 已完成记录的柔和底色（与未完成区分）
  doneBorder: string;
  doneText: string;
}

/** 浅色主题：明亮、通透，适合白天户外强光下查看 */
export const lightPalette: Palette = {
  bg: '#F4F6FA',
  surface: '#FFFFFF',
  surfaceAlt: '#EEF1F6',
  border: '#DCE1EA',
  text: '#1B2330',
  muted: '#6B7688',
  primary: '#2F6BFF',
  primarySoft: '#E6EEFF',
  onPrimary: '#FFFFFF',
  success: '#17996B',
  warning: '#C9821A',
  danger: '#D64545',
  doneBg: '#E9F5EF',
  doneBorder: '#BFE0D0',
  doneText: '#5B7D6E',
};

/** 深色主题：低亮度、低反光，适合夜间/车内上门途中使用 */
export const darkPalette: Palette = {
  bg: '#0B1020',
  surface: '#151C2E',
  surfaceAlt: '#222B42',
  border: '#2E3952',
  text: '#EDF1F9',
  muted: '#98A4BB',
  primary: '#5A8DFF',
  primarySoft: '#21335C',
  onPrimary: '#FFFFFF',
  success: '#3FCB8A',
  warning: '#F0B44A',
  danger: '#F06A6A',
  doneBg: '#142B24',
  doneBorder: '#2A5747',
  doneText: '#8FC4AD',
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
  md: 12,
  lg: 16,
};

/** 兼容旧导入：默认深色（页面应改用 useAppTheme() 以支持切换） */
export const colors: Palette = darkPalette;
