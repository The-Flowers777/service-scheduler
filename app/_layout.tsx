import React from 'react';
import { Stack } from 'expo-router';
import { SQLiteProvider } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { runMigrations } from '../src/db/migrations.ts';
import { ensureSeedData } from '../src/db/seed.ts';
import { useAppTheme } from '../src/hooks/useAppTheme.ts';
import { useSettingsStore } from '../src/store/settings.ts';

function RootNavigator() {
  const { c, isDark } = useAppTheme();
  const screenOptions = {
    headerStyle: { backgroundColor: c.surface },
    headerTintColor: c.text,
    contentStyle: { backgroundColor: c.bg },
    headerBackTitle: '返回',
  };
  return (
    <>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <Stack screenOptions={screenOptions}>
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="appointment/new" options={{ title: '记预约' }} />
        <Stack.Screen name="appointment/[id]" options={{ title: '预约详情' }} />
        <Stack.Screen name="customer/new" options={{ title: '新建客户' }} />
        <Stack.Screen name="customer/[id]" options={{ title: '客户详情' }} />
        <Stack.Screen name="visit/[id]" options={{ title: '服务记录' }} />
        <Stack.Screen name="backup/index" options={{ title: '导入导出' }} />
      </Stack>
    </>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <SQLiteProvider databaseName="service_scheduler.db" onInit={async (db) => {
        await runMigrations(db);
        await ensureSeedData(db);
        await useSettingsStore.getState().hydrate();
      }}>
        <RootNavigator />
      </SQLiteProvider>
    </SafeAreaProvider>
  );
}
