/**
 * 底部 Tab 图标与标题映射。
 * Expo Router 在 (tabs) 分组下生成的路由名为 `today/index`、`customers/index` 等，
 * 因此必须先归一化取首段，否则全部落入默认分支导致四个图标相同。
 */
export type TabKey = 'today' | 'customers' | 'stats' | 'settings';

export interface TabConfig {
  key: TabKey;
  title: string;
  activeIcon: string;
  inactiveIcon: string;
}

export const TAB_CONFIG: Record<TabKey, TabConfig> = {
  today: { key: 'today', title: '排期', activeIcon: 'calendar', inactiveIcon: 'calendar-outline' },
  customers: { key: 'customers', title: '客户', activeIcon: 'people', inactiveIcon: 'people-outline' },
  stats: { key: 'stats', title: '统计', activeIcon: 'bar-chart', inactiveIcon: 'bar-chart-outline' },
  settings: { key: 'settings', title: '设置', activeIcon: 'settings', inactiveIcon: 'settings-outline' },
};

export const TAB_ORDER: readonly TabKey[] = ['today', 'customers', 'stats', 'settings'];

/** 将 `customers/index` 或 `customers` 统一归一化为 `customers`。 */
export function resolveTabKey(routeName: string): TabKey | undefined {
  const firstSegment = routeName.split('/')[0];
  return firstSegment in TAB_CONFIG ? (firstSegment as TabKey) : undefined;
}

export function getTabIconName(routeName: string, focused: boolean): string {
  const key = resolveTabKey(routeName);
  if (!key) return focused ? 'settings' : 'settings-outline';
  const config = TAB_CONFIG[key];
  return focused ? config.activeIcon : config.inactiveIcon;
}
