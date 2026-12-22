import { create } from 'zustand';
import Storage from 'expo-sqlite/kv-store';
import type { FontSizeKey, ThemeMode } from '../theme.ts';

/** 偏好设置持久化：主题模式 + 字号档位，存于 expo-sqlite/kv-store（本地、离线可用）。 */
const KEY_MODE = 'pref.themeMode';
const KEY_FONT = 'pref.fontSize';

function validMode(v: string | null): ThemeMode {
  return v === 'light' || v === 'dark' || v === 'system' ? v : 'dark';
}
function validFont(v: string | null): FontSizeKey {
  return v === 'small' || v === 'normal' || v === 'large' || v === 'xlarge' ? v : 'normal';
}

interface SettingsState {
  themeMode: ThemeMode;
  fontSize: FontSizeKey;
  hydrated: boolean;
  hydrate: () => Promise<void>;
  setThemeMode: (mode: ThemeMode) => void;
  setFontSize: (size: FontSizeKey) => void;
}

export const useSettingsStore = create<SettingsState>((set) => ({
  themeMode: 'dark',
  fontSize: 'normal',
  hydrated: false,
  /** 在数据库初始化完成后调用，读出已保存偏好；失败时保留默认值。 */
  hydrate: async () => {
    try {
      const [mode, font] = await Promise.all([Storage.getItemAsync(KEY_MODE), Storage.getItemAsync(KEY_FONT)]);
      set({ themeMode: validMode(mode), fontSize: validFont(font), hydrated: true });
    } catch {
      set({ hydrated: true });
    }
  },
  setThemeMode: (themeMode) => {
    void Storage.setItemAsync(KEY_MODE, themeMode).catch(() => undefined);
    set({ themeMode });
  },
  setFontSize: (fontSize) => {
    void Storage.setItemAsync(KEY_FONT, fontSize).catch(() => undefined);
    set({ fontSize });
  },
}));
