import React, { useEffect } from 'react';
import { Stack, usePathname } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { SQLiteProvider, useSQLiteContext } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import { AppState } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { runMigrations } from '../src/db/migrations.ts';
import { ensureSeedData } from '../src/db/seed.ts';
import { useAppTheme } from '../src/hooks/useAppTheme.ts';
import { syncAppointmentReminders } from '../src/services/notifications.ts';
import { useSettingsStore } from '../src/store/settings.ts';

/** 路由变化、开关变化或回到前台时静默重排本地提醒；不申请权限，避免启动打扰。 */
function ReminderSync() {
  const db = useSQLiteContext();
  const pathname = usePathname();
  const enabled = useSettingsStore((st) => st.remindersEnabled);
  useEffect(() => {
    void syncAppointmentReminders(db, enabled);
  }, [db, enabled, pathname]);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void syncAppointmentReminders(db, useSettingsStore.getState().remindersEnabled);
    });
    return () => sub.remove();
  }, [db]);
  return null;
}

function RootNavigator() {
  const { c, isDark } = useAppTheme();
  const screenOptions = {
    headerShown: false, // 全 App 取消顶部标题行，仅保留 Tab 栏区分模块
    contentStyle: { backgroundColor: c.bg },
  };
  return (
    <>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <ReminderSync />
      <Stack screenOptions={screenOptions}>
        <Stack.Screen name="index" />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="appointment/new" />
        <Stack.Screen name="appointment/edit" />
        <Stack.Screen name="appointment/[id]" />
        <Stack.Screen name="customer/new" />
        <Stack.Screen name="customer/[id]" />
        <Stack.Screen name="visit/[id]" />
        <Stack.Screen name="backup/index" />
        <Stack.Screen name="trash/index" />
      </Stack>
    </>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <SQLiteProvider databaseName="service_scheduler.db" onInit={async (db) => {
        await Ionicons.loadFont();
        await runMigrations(db);
        await ensureSeedData(db);
        await useSettingsStore.getState().hydrate();
        await useSettingsStore.getState().hydrateAi();
      }}>
        <RootNavigator />
      </SQLiteProvider>
    </SafeAreaProvider>
  );
}
