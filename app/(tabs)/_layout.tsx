import React from 'react';
import { Tabs } from 'expo-router';
import { Text } from 'react-native';
import { colors } from '../../src/theme.ts';

const icons: Record<string, string> = {
  today: '今',
  customers: '客',
  stats: '统',
  settings: '设',
};

export default function TabLayout() {
  return (
    <Tabs
      screenOptions={({ route }) => ({
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border },
        headerStyle: { backgroundColor: colors.surface },
        headerTintColor: colors.text,
        tabBarIcon: ({ color, size }) => (
          <Text style={{ color, fontSize: size - 2, fontWeight: '600' }}>{icons[route.name] ?? '·'}</Text>
        ),
      })}
    >
      <Tabs.Screen name="today" options={{ title: '今日排期' }} />
      <Tabs.Screen name="customers" options={{ title: '客户' }} />
      <Tabs.Screen name="stats" options={{ title: '统计' }} />
      <Tabs.Screen name="settings" options={{ title: '设置' }} />
    </Tabs>
  );
}
