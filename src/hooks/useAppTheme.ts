import { useMemo } from 'react';
import { useColorScheme } from 'react-native';
import { darkPalette, resolvePalette, scaleFont, spacing, radius, type Palette } from '../theme.ts';
import { useSettingsStore } from '../store/settings.ts';

/**
 * 全局主题 Hook：任一页面调用即订阅主题/字号设置，切换后所有页面同步刷新。
 * 返回当前色板 c、字号缩放函数 fs，以及间距/圆角（稳定常量）。
 */
export function useAppTheme(): {
  c: Palette;
  fs: (size: number) => number;
  isDark: boolean;
  spacing: typeof spacing;
  radius: typeof radius;
} {
  const themeMode = useSettingsStore((s) => s.themeMode);
  const fontSize = useSettingsStore((s) => s.fontSize);
  const systemScheme = useColorScheme();
  const systemIsDark = systemScheme === 'dark';

  return useMemo(() => {
    const c = resolvePalette(themeMode, systemIsDark);
    return {
      c,
      fs: (size: number) => scaleFont(size, fontSize),
      isDark: c === darkPalette,
      spacing,
      radius,
    };
  }, [themeMode, fontSize, systemIsDark]);
}
