import { addDays, startOfDay, timeAt } from '../utils/date.ts';

export interface ParsedAppointment {
  raw: string;
  name?: string;
  phone?: string;
  address?: string;
  startAt?: number;
  serviceHint?: string;
  durationHintMin?: number;
  /** 多天多次的连续天数（2–14），来自云端抽槽或后续扩展；本地规则暂不产出。 */
  planDays?: number;
  /** 事务性备注（仅物品、门禁等，不含诊疗内容）。 */
  note?: string;
}

const PHONE_RE = /(?:\+?86[-\s]?)?1[3-9]\d(?:[-\s]?\d){8}/;
const MERIDIEM_RE = /(上午|早上|中午|下午|晚上)\s*(\d{1,2})(?:[:：点](\d{1,2}))?\s*分?/;
const CLOCK_RE = /(\d{1,2})[:：](\d{2})/;
const O_CLOCK_RE = /(\d{1,2})点(半|(\d{1,2})分?)?/;
const SERVICE_WORDS = ['输液', '换药', '护理', '理疗', '康复', '按摩', '针灸', '拔罐', '保洁', '维修', '家教', '美容', '美甲', '宠物', '陪诊'];
const ADDRESS_KEYS = ['路', '街', '号', '栋', '楼', '室', '小区', '大厦', '公寓', 'SOHO', '花园', '苑', '村', '中心', '大厦'];

const CN_DIGITS: Record<string, string> = {
  零: '0', 一: '1', 二: '2', 两: '2', 三: '3', 四: '4',
  五: '5', 六: '6', 七: '7', 八: '8', 九: '9',
};

function cnNumberToDigits(value: string): string {
  if (value === '十') return '10';
  if (value.startsWith('十')) return `1${CN_DIGITS[value[1]] ?? ''}`;
  const tenIndex = value.indexOf('十');
  if (tenIndex > 0) {
    return `${CN_DIGITS[value[0]] ?? '1'}${tenIndex === value.length - 1 ? '0' : CN_DIGITS[value[tenIndex + 1]] ?? ''}`;
  }
  return [...value].map((char) => CN_DIGITS[char] ?? char).join('');
}

function normalize(text: string): string {
  return text
    .replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/[：]/g, ':')
    .replace(/([一二三四五六七八九十两]{1,3})点半/g, (_, n: string) => `${cnNumberToDigits(n)}点30`)
    .replace(/([一二三四五六七八九十两]{1,3})点/g, (_, n: string) => `${cnNumberToDigits(n)}点`)
    .replace(/(上午|早上|中午|下午|晚上)\s*([一二三四五六七八九十两]{1,3})/g, (_, p: string, n: string) => `${p}${cnNumberToDigits(n)}`)
    .replace(/\s+/g, ' ')
    .trim();
}

function parseDate(text: string, now: number): number | null {
  if (/大后天/.test(text)) return startOfDay(addDays(now, 3));
  if (/后天/.test(text)) return startOfDay(addDays(now, 2));
  if (/明天/.test(text)) return startOfDay(addDays(now, 1));
  if (/今天/.test(text)) return startOfDay(now);

  const nextWeek = text.match(/下周([一二三四五六日天])/);
  if (nextWeek) {
    const map: Record<string, number> = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 日: 0, 天: 0 };
    const target = map[nextWeek[1]] ?? 1;
    const current = new Date(now).getDay();
    let delta = (target - current + 7) % 7;
    if (delta === 0) delta = 7;
    return startOfDay(addDays(now, delta));
  }

  const md = text.match(/(\d{1,2})月(\d{1,2})[日号]?/);
  if (md) {
    const d = new Date(now);
    let year = d.getFullYear();
    const candidate = new Date(year, Number(md[1]) - 1, Number(md[2])).getTime();
    if (candidate < startOfDay(now) - 180 * 86_400_000) year += 1;
    return startOfDay(new Date(year, Number(md[1]) - 1, Number(md[2])).getTime());
  }

  const dayOnly = text.match(/(\d{1,2})[日号]/);
  if (dayOnly) {
    const d = new Date(now);
    return startOfDay(new Date(d.getFullYear(), d.getMonth(), Number(dayOnly[1])).getTime());
  }
  return null;
}

function parseTime(text: string, dateBase: number): { ts: number; valid: boolean } {
  const meridiem = text.match(MERIDIEM_RE);
  if (meridiem) {
    let hour = Number(meridiem[2]);
    const minute = Number(meridiem[3] ?? 0);
    const period = meridiem[1];
    if ((period === '下午' || period === '晚上') && hour < 12) hour += 12;
    if (period === '中午' && hour < 12) hour = 12;
    if ((period === '上午' || period === '早上') && hour === 12) hour = 0;
    if (hour > 23 || minute > 59) return { ts: dateBase, valid: false };
    return { ts: timeAt(dateBase, hour, minute), valid: true };
  }
  const clock = text.match(CLOCK_RE);
  if (clock) {
    const hour = Number(clock[1]);
    const minute = Number(clock[2]);
    if (hour > 23 || minute > 59) return { ts: dateBase, valid: false };
    return { ts: timeAt(dateBase, hour, minute), valid: true };
  }
  const oClock = text.match(O_CLOCK_RE);
  if (oClock) {
    const hour = Number(oClock[1]);
    if (hour > 23) return { ts: dateBase, valid: false };
    const minute = oClock[2] === '半' ? 30 : Number(oClock[3] ?? 0);
    return { ts: timeAt(dateBase, hour, minute), valid: true };
  }
  return { ts: dateBase, valid: false };
}

function findAddress(text: string): string | undefined {
  let bestIndex = -1;
  for (const key of ADDRESS_KEYS) {
    const idx = text.indexOf(key);
    if (idx >= 0 && (bestIndex < 0 || idx < bestIndex)) bestIndex = idx;
  }
  if (bestIndex < 0) return undefined;
  let start = bestIndex;
  while (start > 0 && text[start - 1] !== ' ' && !/[，,。]/.test(text[start - 1])) start -= 1;
  let end = text.length;
  for (const word of SERVICE_WORDS) {
    const idx = text.indexOf(word, start);
    if (idx > start && idx < end) end = idx;
  }
  return text.slice(start, end).replace(/^[在去到\s]+/, '').replace(/[，,。\s]+$/, '').trim() || undefined;
}

/**
 * 本地智能填充：只解析姓名、电话、中文日期时间、地址线索。
 * 不做任何医学语义解析；解析失败不影响手动填写。
 */
export function parseQuickText(text: string, now: number = Date.now()): ParsedAppointment {
  const raw = text ?? '';
  const normalized = normalize(raw);
  const result: ParsedAppointment = { raw };

  const phoneMatch = normalized.match(PHONE_RE);
  if (phoneMatch) {
    result.phone = phoneMatch[0].replace(/\D/g, '').slice(-11);
  }

  const dateBase = parseDate(normalized, now);
  if (dateBase != null) {
    const withoutPhone = result.phone ? normalized.replace(result.phone, ' ') : normalized;
    const parsedTime = parseTime(withoutPhone, dateBase);
    if (parsedTime.valid) result.startAt = parsedTime.ts;
  }

  const service = SERVICE_WORDS.find((word) => normalized.includes(word));
  if (service) result.serviceHint = service;

  const duration = normalized.match(/([0-9一二三四五六七八九十两]+(?:\.[0-9]+)?)\s*(?:个)?小时/);
  if (duration) result.durationHintMin = Math.round(Number(cnNumberToDigits(duration[1])) * 60);

  const address = findAddress(normalized);
  if (address) result.address = address;

  const withoutPhone = result.phone ? normalized.replace(result.phone, ' ') : normalized;
  const addressIndex = address ? withoutPhone.indexOf(address) : -1;
  const prefix = addressIndex >= 0 ? withoutPhone.slice(0, addressIndex) : withoutPhone;
  const nameMatch = prefix.match(/([\u4e00-\u9fa5]{2,4})(?:先生|女士|老师|师傅|姐|哥|阿姨)?(?=\s|$|今天|明天|后天|下周|上午|下午|晚上)/);
  if (nameMatch) result.name = nameMatch[1];

  return result;
}
