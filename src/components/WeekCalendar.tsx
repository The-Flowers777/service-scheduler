import React, { useMemo } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useAppTheme } from '../hooks/useAppTheme.ts';
import { dateKey, isSameDay } from '../utils/date.ts';

const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日'];

interface Props {
  /** 连续 N 周的日期时间戳（N*7 个，周一开头），通常 2 周即 2 行 */
  days: number[];
  label: string;
  selectedDate: number;
  markedDays: Set<string>;
  onPrev: () => void;
  onNext: () => void;
  onSelectDate: (dateTs: number) => void;
}

/** 紧凑周历：只显示 2–3 行日期（本周 + 下周），按周翻页，保留预约打点与选中高亮。 */
export function WeekCalendar({ days, label, selectedDate, markedDays, onPrev, onNext, onSelectDate }: Props) {
  const { c, fs, spacing, radius } = useAppTheme();
  const s = useMemo(() => StyleSheet.create({
    wrap: { backgroundColor: c.surface, borderRadius: radius.md, borderWidth: 1, borderColor: c.border, paddingVertical: spacing.sm },
    header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.sm, marginBottom: spacing.xs },
    nav: { width: 32, height: 30, alignItems: 'center', justifyContent: 'center' },
    navText: { color: c.text, fontSize: fs(22), lineHeight: 26 },
    title: { color: c.text, fontSize: fs(15), fontWeight: '600' },
    weekRow: { flexDirection: 'row', paddingHorizontal: spacing.xs, marginBottom: 2 },
    weekday: { flex: 1, textAlign: 'center', color: c.muted, fontSize: fs(11) },
    grid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: spacing.xs },
    cell: { width: '14.2857%', height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm },
    cellSelected: { backgroundColor: c.primary },
    day: { color: c.text, fontSize: fs(14) },
    daySelected: { color: c.onPrimary, fontWeight: '600' },
    dayToday: { color: c.primary, fontWeight: '700' },
    dot: { width: 5, height: 5, borderRadius: 3, marginTop: 2, backgroundColor: 'transparent' },
    dotMarked: { backgroundColor: c.warning },
    dotSelected: { backgroundColor: c.onPrimary },
  }), [c, fs, spacing, radius]);

  const now = Date.now();

  return (
    <View style={s.wrap}>
      <View style={s.header}>
        <TouchableOpacity style={s.nav} onPress={onPrev} accessibilityRole="button">
          <Text style={s.navText}>‹</Text>
        </TouchableOpacity>
        <Text style={s.title}>{label}</Text>
        <TouchableOpacity style={s.nav} onPress={onNext} accessibilityRole="button">
          <Text style={s.navText}>›</Text>
        </TouchableOpacity>
      </View>

      <View style={s.weekRow}>
        {WEEKDAYS.map((w) => <Text key={w} style={s.weekday}>{w}</Text>)}
      </View>

      <View style={s.grid}>
        {days.map((ts) => {
          const key = dateKey(ts);
          const selected = isSameDay(ts, selectedDate);
          const today = isSameDay(ts, now);
          const marked = markedDays.has(key);
          return (
            <TouchableOpacity key={key} style={[s.cell, selected && s.cellSelected]} onPress={() => onSelectDate(ts)}>
              <Text style={[s.day, selected && s.daySelected, !selected && today && s.dayToday]}>
                {new Date(ts).getDate()}
              </Text>
              <View style={[s.dot, marked && s.dotMarked, selected && marked && s.dotSelected]} />
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}
