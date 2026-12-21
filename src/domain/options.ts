/** 记预约表单的静态选项，集中定义便于测试与复用。 */

export const DATE_CHIPS = ['今天', '明天', '后天'] as const;

export const TIME_CHIPS = [
  { label: '6:00', hour: 6, minute: 0 },
  { label: '12:00', hour: 12, minute: 0 },
  { label: '17:00', hour: 17, minute: 0 },
] as const;

export const PLAN_MIN = 2;
export const PLAN_MAX = 14;
export const PLAN_DEFAULT = 3;
