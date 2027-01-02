import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import type { SQLiteDatabase } from 'expo-sqlite';
import { listUpcomingPlannedVisits } from '../dao/serviceVisits.ts';
import {
  computeReminderTriggers,
  REMINDER_CHANNEL_ID,
  REMINDER_LOOKAHEAD_DAYS,
} from '../domain/reminders.ts';

/** 前台收到提醒时也弹横幅，避免用户正在使用 App 时漏看。 */
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

async function ensureChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(REMINDER_CHANNEL_ID, {
    name: '上门提醒',
    description: '当天早间与上门前 1 小时的本地提醒',
    importance: Notifications.AndroidImportance.DEFAULT,
    vibrationPattern: [0, 250, 250, 250],
    lightColor: '#1E6FA8',
  });
}

/** 当前已排定的本地提醒条数。 */
export async function getScheduledReminderCount(): Promise<number> {
  try {
    const list = await Notifications.getAllScheduledNotificationsAsync();
    return list.length;
  } catch {
    return 0;
  }
}

/** 检查通知权限（不弹窗）。 */
export async function hasReminderPermission(): Promise<boolean> {
  try {
    const perm = await Notifications.getPermissionsAsync();
    return Boolean(perm.granted);
  } catch {
    return false;
  }
}

/** 主动请求通知权限（仅用户开启提醒时调用）。 */
export async function requestReminderPermission(): Promise<boolean> {
  try {
    await ensureChannel();
    const perm = await Notifications.requestPermissionsAsync();
    return Boolean(perm.granted);
  } catch {
    return false;
  }
}

/**
 * 按当前数据库排期重排全部本地提醒：先清空旧计划再按幂等 identifier 重新调度。
 * - 关闭或权限未授予时清空所有计划，绝不抛错影响主流程；
 * - 仅使用 bestEffort 投递，不需要精确闹钟权限，避免 Android 12+ 权限政策问题。
 */
export async function syncAppointmentReminders(
  db: SQLiteDatabase,
  enabled: boolean,
  options: { requestPermission?: boolean } = {},
): Promise<number> {
  try {
    if (!enabled) {
      await Notifications.cancelAllScheduledNotificationsAsync();
      return 0;
    }
    const granted = options.requestPermission
      ? await requestReminderPermission()
      : await hasReminderPermission();
    if (!granted) {
      await Notifications.cancelAllScheduledNotificationsAsync();
      return 0;
    }
    await ensureChannel();
    const now = Date.now();
    const visits = await listUpcomingPlannedVisits(db, now, now + REMINDER_LOOKAHEAD_DAYS * 86_400_000);
    const triggers = computeReminderTriggers({ visits, now });
    await Notifications.cancelAllScheduledNotificationsAsync();
    await Promise.all(triggers.map((t) => Notifications.scheduleNotificationAsync({
      identifier: t.identifier,
      content: { title: t.title, body: t.body },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: new Date(t.ts),
        ...(Platform.OS === 'android' ? { channelId: REMINDER_CHANNEL_ID } : {}),
      },
    })));
    return triggers.length;
  } catch {
    // 提醒属于增强能力，任何系统异常都静默降级，不影响记预约。
    return 0;
  }
}
