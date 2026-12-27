import React, { useMemo } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useAppTheme } from '../hooks/useAppTheme.ts';
import { buildMonthGrid, dateKey, isSameDay } from '../utils/date.ts';

const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日'];

interface Props {
  monthTs: number;
  selectedDate: number;
  markedDays: Set<string>;
  onPrev: () => void;
  onNext: () => void;
  onToday: () => void;
  onSelectDate: (ts: number, inMonth: boolean) => void;
}

/** 完整月历：显示当月全部日期（含跨月补位），周一开头，支持预约打点与快速回今天。 */
export function MonthCalendar({ monthTs, selectedDate, markedDays, onPrev, onNext, onToday, onSelectDate }: Props) {
  const { c, fs, spacing, radius } = useAppTheme();
  const s = useMemo(() => StyleSheet.create({
    wrap: {
      backgroundColor: c.surface, borderRadius: radius.md,
      borderWidth: 1, borderColor: c.border, paddingVertical: spacing.sm,
      shadowColor: c.shadow, shadowOpacity: 0.06, shadowOffset: { width: 0, height: 2 },
      shadowRadius: 8, elevation: 2,
    },
    header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.sm, marginBottom: spacing.xs },
    nav: { width: 32, height: 30, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
    navBg: { backgroundColor: c.surfaceAlt },
    title: { color: c.text, fontSize: fs(16), fontWeight: '600' },
    todayBtn: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.lg, backgroundColor: c.accentSoft },
    todayText: { color: c.accent, fontSize: fs(12), fontWeight: '600' },
    weekRow: { flexDirection: 'row', paddingHorizontal: spacing.xs, marginBottom: 2 },
    weekday: { flex: 1, textAlign: 'center', color: c.muted, fontSize: fs(11), fontWeight: '500' },
    weekdayEnd: { color: c.gold },
    grid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: spacing.xs },
    cell: { width: '14.2857%', height: 46, alignItems: 'center', justifyContent: 'center', borderRadius: 12 },
    cellSelected: { overflow: 'hidden' },
    selectedFill: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
    todayRing: { borderWidth: 1.5, borderColor: c.accent },
    day: { color: c.text, fontSize: fs(14) },
    dayOut: { color: c.muted, opacity: 0.45 },
    daySelected: { color: c.onPrimary, fontWeight: '600' },
    dayToday: { color: c.accent, fontWeight: '700' },
    dot: { width: 5, height: 5, borderRadius: 3, marginTop: 2 },
    dotMarked: { backgroundColor: c.gold },
    dotSelected: { backgroundColor: c.onPrimary },
  }), [c, fs, spacing, radius]);

  const now = Date.now();
  const d = new Date(monthTs);
  const cells = useMemo(() => buildMonthGrid(d.getFullYear(), d.getMonth()), [d.getFullYear(), d.getMonth()]);

  return (
    <View style={s.wrap}>
      <View style={s.header}>
        <TouchableOpacity style={[s.nav, s.navBg]} onPress={onPrev} accessibilityRole="button" accessibilityLabel="上个月">
          <Ionicons name="chevron-back" size={18} color={c.text} />
        </TouchableOpacity>
        <Text style={s.title}>{d.getFullYear()} 年 {d.getMonth() + 1} 月</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <TouchableOpacity style={s.todayBtn} onPress={onToday} accessibilityRole="button">
            <Text style={s.todayText}>今天</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[s.nav, s.navBg]} onPress={onNext} accessibilityRole="button" accessibilityLabel="下个月">
            <Ionicons name="chevron-forward" size={18} color={c.text} />
          </TouchableOpacity>
        </View>
      </View>

      <View style={s.weekRow}>
        {WEEKDAYS.map((w, idx) => <Text key={w} style={[s.weekday, idx >= 5 && s.weekdayEnd]}>{w}</Text>)}
      </View>

      <View style={s.grid}>
        {cells.map((cell) => {
          const key = dateKey(cell.ts);
          const selected = isSameDay(cell.ts, selectedDate);
          const today = isSameDay(cell.ts, now);
          const marked = markedDays.has(key);
          return (
            <TouchableOpacity
              key={key}
              style={[s.cell, selected && s.cellSelected]}
              onPress={() => onSelectDate(cell.ts, cell.inMonth)}
              accessibilityRole="button"
              accessibilityLabel={key}
            >
              {selected ? (
                <LinearGradient colors={[c.primary, c.primaryEnd]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.selectedFill}>
                  <Text style={[s.day, s.daySelected]} numberOfLines={1}>{cell.day}</Text>
                </LinearGradient>
              ) : (
                <View style={[s.selectedFill, today && s.todayRing]}>
                  <Text style={[s.day, !cell.inMonth && s.dayOut, today && s.dayToday]} numberOfLines={1}>{cell.day}</Text>
                </View>
              )}
              <View style={[s.dot, marked && s.dotMarked, selected && marked && s.dotSelected]} />
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}
