import React, { useMemo } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { buildMonthGrid, dateKey, isSameDay } from '../utils/date.ts';
import { colors, radius, spacing } from '../theme.ts';

const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日'];

interface Props {
  /** 当前显示的月份（任意该月内的时间戳） */
  month: number;
  /** 当前选中的日期 */
  selectedDate: number;
  /** 有预约的日期键集合 YYYY-MM-DD */
  markedDays: Set<string>;
  onMonthChange: (monthTs: number) => void;
  onSelectDate: (dateTs: number) => void;
}

export function MonthCalendar({ month, selectedDate, markedDays, onMonthChange, onSelectDate }: Props) {
  const cells = useMemo(() => {
    const d = new Date(month);
    return buildMonthGrid(d.getFullYear(), d.getMonth());
  }, [month]);

  const now = Date.now();
  const d = new Date(month);

  return (
    <View style={styles.wrap}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.nav} onPress={() => onMonthChange(new Date(d.getFullYear(), d.getMonth() - 1, 1).getTime())}>
          <Text style={styles.navText}>‹</Text>
        </TouchableOpacity>
        <Text style={styles.title}>{d.getFullYear()} 年 {d.getMonth() + 1} 月</Text>
        <TouchableOpacity style={styles.nav} onPress={() => onMonthChange(new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime())}>
          <Text style={styles.navText}>›</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.weekRow}>
        {WEEKDAYS.map((w) => <Text key={w} style={styles.weekday}>{w}</Text>)}
      </View>

      <View style={styles.grid}>
        {cells.map((cell) => {
          const key = dateKey(cell.ts);
          const selected = isSameDay(cell.ts, selectedDate);
          const today = isSameDay(cell.ts, now);
          const marked = markedDays.has(key);
          return (
            <TouchableOpacity
              key={key}
              style={[styles.cell, selected && styles.cellSelected]}
              onPress={() => onSelectDate(cell.ts)}
            >
              <Text style={[
                styles.day,
                !cell.inMonth && styles.dayOutside,
                selected && styles.daySelected,
                !selected && today && styles.dayToday,
              ]}>{cell.day}</Text>
              <View style={[styles.dot, marked && styles.dotMarked, selected && marked && styles.dotSelected]} />
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, paddingVertical: spacing.md },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.md, marginBottom: spacing.sm },
  nav: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  navText: { color: colors.text, fontSize: 24, lineHeight: 28 },
  title: { color: colors.text, fontSize: 16, fontWeight: '600' },
  weekRow: { flexDirection: 'row', paddingHorizontal: spacing.sm, marginBottom: spacing.xs },
  weekday: { flex: 1, textAlign: 'center', color: colors.muted, fontSize: 12 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: spacing.sm },
  cell: { width: '14.2857%', height: 46, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm },
  cellSelected: { backgroundColor: colors.primary },
  day: { color: colors.text, fontSize: 15 },
  dayOutside: { color: colors.border },
  daySelected: { color: '#FFFFFF', fontWeight: '600' },
  dayToday: { color: colors.primary, fontWeight: '600' },
  dot: { width: 5, height: 5, borderRadius: 3, marginTop: 3, backgroundColor: 'transparent' },
  dotMarked: { backgroundColor: colors.warning },
  dotSelected: { backgroundColor: '#FFFFFF' },
});
