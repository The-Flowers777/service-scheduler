import React from 'react';
import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { View } from 'react-native';
import { useAppTheme } from '../../src/hooks/useAppTheme.ts';

export default function TabLayout() {
  const { c, fs } = useAppTheme();
  return (
    <Tabs
      screenOptions={({ route }) => ({
        tabBarActiveTintColor: c.primary,
        tabBarInactiveTintColor: c.muted,
        tabBarStyle: {
          backgroundColor: c.surface,
          borderTopWidth: 1,
          borderTopColor: c.border,
          height: 64,
          paddingBottom: 6,
          paddingTop: 6,
        },
        headerShown: false,
        tabBarLabelStyle: { fontSize: fs(10), fontWeight: '600', marginTop: 2 },
        tabBarIcon: ({ focused }) => {
          const name = route.name === 'today' ? (focused ? 'calendar' : 'calendar-outline')
            : route.name === 'customers' ? (focused ? 'people' : 'people-outline')
            : route.name === 'stats' ? (focused ? 'stats-chart' : 'stats-chart-outline')
            : (focused ? 'settings' : 'settings-outline');
          return (
            <View style={{
              width: 42, height: 26, borderRadius: 13,
              backgroundColor: focused ? c.primarySoft : 'transparent',
              alignItems: 'center', justifyContent: 'center',
            }}>
              <Ionicons name={name} size={20} color={focused ? c.primary : c.muted} />
            </View>
          );
        },
      })}
    >
      <Tabs.Screen name="today" options={{ title: '排期' }} />
      <Tabs.Screen name="customers" options={{ title: '客户' }} />
      <Tabs.Screen name="stats" options={{ title: '统计' }} />
      <Tabs.Screen name="settings" options={{ title: '设置' }} />
    </Tabs>
  );
}
