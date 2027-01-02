import { create } from 'zustand';
import Storage from 'expo-sqlite/kv-store';
import type { ConflictMode } from '../domain/conflict.ts';
import type { FontSizeKey, ThemeMode } from '../theme.ts';

/** 偏好设置持久化：主题模式 + 字号档位 + 云端 AI（可选、默认关闭），存于 expo-sqlite/kv-store（本地、离线可用）。 */
const KEY_MODE = 'pref.themeMode';
const KEY_FONT = 'pref.fontSize';
const KEY_AI_FILL = 'pref.aiFillEnabled';
const KEY_AI_VOICE = 'pref.aiVoiceEnabled';
const KEY_AI_NOTE = 'pref.aiNoteEnabled';
const KEY_AI_ENDPOINT = 'pref.aiEndpoint';
const KEY_AI_TOKEN = 'pref.aiToken';
const KEY_CONFLICT = 'pref.conflictMode';
const KEY_REMINDERS = 'pref.remindersEnabled';

function validMode(v: string | null): ThemeMode {
  return v === 'light' || v === 'dark' || v === 'system' ? v : 'dark';
}
function validFont(v: string | null): FontSizeKey {
  return v === 'small' || v === 'normal' || v === 'large' || v === 'xlarge' ? v : 'normal';
}
function validBool(v: string | null, fallback: boolean): boolean {
  if (v === '1' || v === 'true') return true;
  if (v === '0' || v === 'false') return false;
  return fallback;
}
function validConflictMode(v: string | null): ConflictMode {
  return v === 'warn' ? 'warn' : 'block';
}

interface SettingsState {
  themeMode: ThemeMode;
  fontSize: FontSizeKey;
  conflictMode: ConflictMode;
  remindersEnabled: boolean;
  aiFillEnabled: boolean;
  aiVoiceEnabled: boolean;
  aiNoteEnabled: boolean;
  aiEndpoint: string;
  aiToken: string;
  hydrated: boolean;
  hydrate: () => Promise<void>;
  hydrateAi: () => Promise<void>;
  setThemeMode: (mode: ThemeMode) => void;
  setFontSize: (size: FontSizeKey) => void;
  setConflictMode: (mode: ConflictMode) => void;
  setRemindersEnabled: (on: boolean) => void;
  setAiFillEnabled: (on: boolean) => void;
  setAiVoiceEnabled: (on: boolean) => void;
  setAiNoteEnabled: (on: boolean) => void;
  setAiEndpoint: (url: string) => void;
  setAiToken: (token: string) => void;
}

export const useSettingsStore = create<SettingsState>((set) => ({
  themeMode: 'dark',
  fontSize: 'normal',
  conflictMode: 'block',
  remindersEnabled: true,
  aiFillEnabled: false,
  aiVoiceEnabled: true,
  aiNoteEnabled: false,
  aiEndpoint: '',
  aiToken: '',
  hydrated: false,
  /** 在数据库初始化完成后调用，读出已保存偏好；失败时保留默认值。 */
  hydrate: async () => {
    try {
      const [mode, font, conflict, reminders] = await Promise.all([
        Storage.getItemAsync(KEY_MODE), Storage.getItemAsync(KEY_FONT),
        Storage.getItemAsync(KEY_CONFLICT), Storage.getItemAsync(KEY_REMINDERS),
      ]);
      set({
        themeMode: validMode(mode), fontSize: validFont(font),
        conflictMode: validConflictMode(conflict),
        remindersEnabled: validBool(reminders, true),
        hydrated: true,
      });
    } catch {
      set({ hydrated: true });
    }
  },
  /** 云端 AI 配置按需读取，避免启动关键路径被可选功能拖慢。 */
  hydrateAi: async () => {
    try {
      const [fill, voice, note, endpoint, token] = await Promise.all([
        Storage.getItemAsync(KEY_AI_FILL),
        Storage.getItemAsync(KEY_AI_VOICE),
        Storage.getItemAsync(KEY_AI_NOTE),
        Storage.getItemAsync(KEY_AI_ENDPOINT),
        Storage.getItemAsync(KEY_AI_TOKEN),
      ]);
      set({
        aiFillEnabled: validBool(fill, false),
        aiVoiceEnabled: validBool(voice, true),
        aiNoteEnabled: validBool(note, false),
        aiEndpoint: endpoint ?? '',
        aiToken: token ?? '',
      });
    } catch {
      // 读取失败保持默认关闭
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
  setConflictMode: (conflictMode) => {
    void Storage.setItemAsync(KEY_CONFLICT, conflictMode).catch(() => undefined);
    set({ conflictMode });
  },
  setRemindersEnabled: (remindersEnabled) => {
    void Storage.setItemAsync(KEY_REMINDERS, remindersEnabled ? '1' : '0').catch(() => undefined);
    set({ remindersEnabled });
  },
  setAiFillEnabled: (aiFillEnabled) => {
    void Storage.setItemAsync(KEY_AI_FILL, aiFillEnabled ? '1' : '0').catch(() => undefined);
    set({ aiFillEnabled });
  },
  setAiVoiceEnabled: (aiVoiceEnabled) => {
    void Storage.setItemAsync(KEY_AI_VOICE, aiVoiceEnabled ? '1' : '0').catch(() => undefined);
    set({ aiVoiceEnabled });
  },
  setAiNoteEnabled: (aiNoteEnabled) => {
    void Storage.setItemAsync(KEY_AI_NOTE, aiNoteEnabled ? '1' : '0').catch(() => undefined);
    set({ aiNoteEnabled });
  },
  setAiEndpoint: (aiEndpoint) => {
    void Storage.setItemAsync(KEY_AI_ENDPOINT, aiEndpoint).catch(() => undefined);
    set({ aiEndpoint });
  },
  setAiToken: (aiToken) => {
    void Storage.setItemAsync(KEY_AI_TOKEN, aiToken).catch(() => undefined);
    set({ aiToken });
  },
}));
