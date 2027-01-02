import { formatDate, formatTime, startOfDay, timeAt } from '../utils/date.ts';

export const REMINDER_MORNING_HOUR = 8;
export const REMINDER_LEAD_MINUTES = 60;
export const REMINDER_LOOKAHEAD_DAYS = 31;
export const REMINDER_CHANNEL_ID = 'visit-reminders';

export interface RemindableVisit {
  id: string;
  scheduled_at: number;
  status: string;
  customer_name: string;
  service_type_name: string;
}

export interface ReminderTrigger {
  identifier: string;
  visitId: string;
  ts: number;
  kind: 'morning' | 'lead';
  title: string;
  body: string;
}

/**
 * 纯函数：为待服务上门计算「当天早间」与「上门前 1 小时」两个本地提醒点。
 * - 只处理未来 planned 上门；
 * - 已过去时间点不生成（不补发过期提醒）；
 * - 早间提醒晚于上门时间（如 6:00 上门）时跳过；
 * - 两个时间点重合时只保留早间提醒；
 * - identifier 由 visitId + kind 组成，便于重排时幂等覆盖。
 */
export function computeReminderTriggers(params: {
  visits: RemindableVisit[];
  now?: number;
  morningHour?: number;
  leadMinutes?: number;
}): ReminderTrigger[] {
  const now = params.now ?? Date.now();
  const morningHour = params.morningHour ?? REMINDER_MORNING_HOUR;
  const leadMinutes = params.leadMinutes ?? REMINDER_LEAD_MINUTES;
  const out: ReminderTrigger[] = [];

  for (const v of params.visits) {
    if (v.status !== 'planned' || v.scheduled_at <= now) continue;
    const when = `${formatDate(v.scheduled_at)} ${formatTime(v.scheduled_at)} ${v.service_type_name}`;

    const morningTs = timeAt(startOfDay(v.scheduled_at), morningHour, 0);
    const leadTs = v.scheduled_at - leadMinutes * 60_000;
    const candidates: { kind: 'morning' | 'lead'; ts: number }[] = [];
    if (morningTs > now && morningTs < v.scheduled_at) candidates.push({ kind: 'morning', ts: morningTs });
    if (leadTs > now && (morningTs <= now || morningTs >= v.scheduled_at || leadTs !== morningTs)) {
      candidates.push({ kind: 'lead', ts: leadTs });
    }

    for (const c of candidates) {
      out.push({
        identifier: `visit-${v.id}-${c.kind}`,
        visitId: v.id,
        ts: c.ts,
        kind: c.kind,
        title: `上门提醒 · ${v.customer_name}`,
        body: c.kind === 'morning' ? `今日安排：${when}` : `即将上门：${when}`,
      });
    }
  }
  return out.sort((a, b) => a.ts - b.ts);
}
