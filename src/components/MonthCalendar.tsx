import React, { useMemo } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useAppTheme } from '../hooks/useAppTheme.ts';
import { buildMonthGrid, dateKey, isSameDay } from '../utils/date.ts';

const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日'];

interface Props {
  month: number;
  selectedDate: number;
  markedDays: Set<string>;
  onMonthChange: (monthTs: number) => void;
  onSelectDate: (dateTs: number) => void;
}

export function MonthCalendar({ month, selectedDate, markedDays, onMonthChange, onSelectDate }: Props) {
  const { c, fs, spacing, radius } = useAppTheme();
  const s = useMemo(() => StyleSheet.create({
    wrap: { backgroundColor: c.surface, borderRadius: radius.md, borderWidth: 1, borderColor: c.border, paddingVertical: spacing.md },
    header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.md, marginBottom: spacing.sm },
    nav: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
    navText: { color: c.text, fontSize: fs(24), lineHeight: 28 },
    title: { color: c.text, fontSize: fs(16), fontWeight: '600' },
    weekRow: { flexDirection: 'row', paddingHorizontal: spacing.sm, marginBottom: spacing.xs },
    weekday: { flex: 1, textAlign: 'center', color: c.muted, fontSize: fs(12) },
    grid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: spacing.sm },
    cell: { width: '14.2857%', height: 46, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm },
    cellSelected: { backgroundColor: c.primary },
    day: { color: c.text, fontSize: fs(15) },
    dayOutside: { color: c.border },
    daySelected: { color: c.onPrimary, fontWeight: '600' },
    dayToday: { color: c.primary, fontWeight: '600' },
    dot: { width: 5, height: 5, borderRadius: 3, marginTop: 3, backgroundColor: 'transparent' },
    dotMarked: { backgroundColor: c.warning },
    dotSelected: { backgroundColor: c.onPrimary },
  }), [c, fs, spacing, radius]);

  const cells = useMemo(() => {
    const d = new Date(month);
    return buildMonthGrid(d.getFullYear(), d.getMonth());
  }, [month]);

  const now = Date.now();
  const d = new Date(month);

  return (
    <View style={s.wrap}>
      <View style={s.header}>
        <TouchableOpacity style={s.nav} onPress={() => onMonthChange(new Date(d.getFullYear(), d.getMonth() - 1, 1).getTime())}>
          <Text style={s.navText}>‹</Text>
        </TouchableOpacity>
        <Text style={s.title}>{d.getFullYear()} 年 {d.getMonth() + 1} 月</Text>
        <TouchableOpacity style={s.nav} onPress={() => onMonthChange(new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime())}>
          <Text style={s.navText}>›</Text>
        </TouchableOpacity>
      </View>

      <View style={s.weekRow}>
        {WEEKDAYS.map((w) => <Text key={w} style={s.weekday}>{w}</Text>)}
      </View>

      <View style={s.grid}>
        {cells.map((cell) => {
          const key = dateKey(cell.ts);
          const selected = isSameDay(cell.ts, selectedDate);
          const today = isSameDay(cell.ts, now);
          const marked = markedDays.has(key);
          return (
            <TouchableOpacity key={key} style={[s.cell, selected && s.cellSelected]} onPress={() => onSelectDate(cell.ts)}>
              <Text style={[
                s.day,
                !cell.inMonth && s.dayOutside,
                selected && s.daySelected,
                !selected && today && s.dayToday,
              ]}>{cell.day}</Text>
              <View style={[s.dot, marked && s.dotMarked, selected && marked && s.dotSelected]} />
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}
