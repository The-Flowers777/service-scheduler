import React from 'react';
import { Tabs } from 'expo-router';
import { Text } from 'react-native';
import { useAppTheme } from '../../src/hooks/useAppTheme.ts';

const icons: Record<string, string> = {
  today: '今',
  customers: '客',
  stats: '统',
  settings: '设',
};

export default function TabLayout() {
  const { c, fs } = useAppTheme();
  return (
    <Tabs
      screenOptions={({ route }) => ({
        tabBarActiveTintColor: c.primary,
        tabBarInactiveTintColor: c.muted,
        tabBarStyle: { backgroundColor: c.surface, borderTopColor: c.border },
        headerStyle: { backgroundColor: c.surface },
        headerTintColor: c.text,
        tabBarLabelStyle: { fontSize: fs(11) },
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
