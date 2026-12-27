import React from 'react';
import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '../../src/hooks/useAppTheme.ts';
import { getTabIconName } from '../../src/domain/tabIcons.ts';

/** Tab 栏可视内容高度（不含系统底部安全区），确保 6-7 英寸机型图标与文字完整显示。 */
const TAB_BAR_CONTENT_HEIGHT = 72;

export default function TabLayout() {
  const { c, fs } = useAppTheme();
  const insets = useSafeAreaInsets();
  // 不用固定 paddingBottom，避免覆盖 React Navigation 默认的安全区留白导致文字贴边/裁切
  const bottomPad = Math.max(insets.bottom, 8);

  return (
    <Tabs
      screenOptions={({ route }) => ({
        tabBarActiveTintColor: c.primary,
        tabBarInactiveTintColor: c.muted,
        tabBarStyle: {
          backgroundColor: c.surface,
          borderTopWidth: 1,
          borderTopColor: c.border,
          height: TAB_BAR_CONTENT_HEIGHT + bottomPad,
          paddingTop: 8,
          paddingBottom: bottomPad,
        },
        tabBarItemStyle: { paddingVertical: 4, justifyContent: 'center' },
        headerShown: false,
        tabBarLabelStyle: {
          fontSize: fs(11),
          fontWeight: '600',
          marginTop: 3,
          lineHeight: fs(15),
          includeFontPadding: false,
        },
        tabBarIcon: ({ focused }) => {
          const name = getTabIconName(route.name, focused) as React.ComponentProps<typeof Ionicons>['name'];
          return (
            <View style={{
              width: 46,
              height: 28,
              borderRadius: 14,
              backgroundColor: focused ? c.primarySoft : 'transparent',
              alignItems: 'center',
              justifyContent: 'center',
            }}>
              <Ionicons name={name} size={fs(21)} color={focused ? c.primary : c.muted} />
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
