import React from 'react';
import { Stack } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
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
    headerShown: false, // 全 App 取消顶部标题行，仅保留 Tab 栏区分模块
    contentStyle: { backgroundColor: c.bg },
  };
  return (
    <>
      <StatusBar style={isDark ? 'light' : 'dark'} />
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
