import React, { useCallback, useMemo, useState } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Badge, Card, EmptyState, Loading, Screen, SectionTitle } from '../../../src/components/ui.tsx';
import { WeekCalendar } from '../../../src/components/WeekCalendar.tsx';
import { listActiveDateKeys, listAppointmentsOnDate, type AppointmentListItem } from '../../../src/dao/appointments.ts';
import { payStatusLabel } from '../../../src/domain/billing.ts';
import { isAppointmentCompleted, sortDayAppointments } from '../../../src/domain/listOrder.ts';
import { useAppTheme } from '../../../src/hooks/useAppTheme.ts';
import { addDays, buildWeekStrip, endOfDay, formatDate, formatTime, startOfDay } from '../../../src/utils/date.ts';

export default function TodayScreen() {
  const db = useSQLiteContext();
  const { c, fs, spacing } = useAppTheme();
  const s = useMemo(() => makeStyles(c, fs, spacing), [c, fs, spacing]);
  const [selectedDate, setSelectedDate] = useState(() => Date.now());
  const [weekOffset, setWeekOffset] = useState(0);
  const [markedDays, setMarkedDays] = useState<Set<string>>(new Set());
  const [rows, setRows] = useState<AppointmentListItem[]>([]);
  const [loading, setLoading] = useState(true);

  // 本周 + 下周，共 2 行 14 天；左右箭头按周翻页
  const weekDays = useMemo(
    () => buildWeekStrip(addDays(startOfDay(Date.now()), weekOffset * 7), 2),
    [weekOffset],
  );
  const rangeFrom = weekDays[0];
  const rangeTo = endOfDay(weekDays[weekDays.length - 1]);
  const weekLabel = weekOffset === 0
    ? '本周 · 下周'
    : `${new Date(rangeFrom).getMonth() + 1}/${new Date(rangeFrom).getDate()} – ${new Date(rangeTo).getMonth() + 1}/${new Date(rangeTo).getDate()}`;

  useFocusEffect(useCallback(() => {
    let active = true;
    setLoading(true);
    void Promise.all([
      listAppointmentsOnDate(db, startOfDay(selectedDate), endOfDay(selectedDate), 'time'),
      listActiveDateKeys(db, rangeFrom, rangeTo),
    ]).then(([data, keys]) => {
      if (!active) return;
      setRows(sortDayAppointments(data));
      setMarkedDays(new Set(keys));
      setLoading(false);
    });
    return () => { active = false; };
  }, [db, selectedDate, rangeFrom, rangeTo]));

  const handleSelectDate = (ts: number) => setSelectedDate(ts);

  return (
    <Screen
      fab={
        <TouchableOpacity style={s.fabButton} onPress={() => router.push('/appointment/new')}>
          <Text style={s.fabText}>＋</Text>
        </TouchableOpacity>
      }
    >
      <WeekCalendar
        days={weekDays}
        label={weekLabel}
        selectedDate={selectedDate}
        markedDays={markedDays}
        onPrev={() => setWeekOffset((v) => v - 1)}
        onNext={() => setWeekOffset((v) => v + 1)}
        onSelectDate={handleSelectDate}
      />

      <SectionTitle>{formatDate(selectedDate)} 的预约{rows.length > 0 ? `（${rows.length}）` : ''}</SectionTitle>
      {loading ? <Loading /> : rows.length === 0 ? <EmptyState text="当天暂无预约，点右下角「＋」添加" /> : (
        rows.map((item) => {
          const done = isAppointmentCompleted(item);
          const payTone = done ? 'success' : item.pay_status === 'due' ? 'warning' : 'neutral';
          const badgeLabel = done ? (item.pay_status === 'paid' ? '已收 · 完成' : '已完成') : payStatusLabel(item.pay_status);
          return (
            <TouchableOpacity key={item.id} onPress={() => router.push(`/appointment/${item.id}`)}>
              <Card style={done ? s.doneCard : undefined}>
                <View style={s.timeRow}>
                  <Text style={done ? s.doneTime : s.time}>
                    {done ? '✓ ' : ''}{formatTime(item.start_at)}
                  </Text>
                  <Badge label={badgeLabel} tone={payTone} />
                </View>
                <Text style={done ? s.doneName : s.name}>{item.customer_name} · {item.service_type_name}</Text>
                <Text style={s.meta}>
                  {item.mode === 'multi' ? `共 ${item.plan_count} 次，已完成 ${item.used_count} 次` : '单次服务'}
                  {item.customer_address ? `　|　${item.customer_address}` : ''}
                </Text>
              </Card>
            </TouchableOpacity>
          );
        })
      )}
    </Screen>
  );
}

function makeStyles(c: ReturnType<typeof useAppTheme>['c'], fs: (n: number) => number, spacing: { xs: number; sm: number; md: number; lg: number; xl: number }) {
  return StyleSheet.create({
    fabButton: { width: 56, height: 56, borderRadius: 28, backgroundColor: c.primary, alignItems: 'center', justifyContent: 'center' },
    fabText: { color: c.onPrimary, fontSize: fs(30), lineHeight: 32, fontWeight: '400' },
    timeRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    time: { color: c.primary, fontSize: fs(15), fontWeight: '600' },
    name: { color: c.text, fontSize: fs(16), fontWeight: '600', marginTop: spacing.sm },
    meta: { color: c.muted, fontSize: fs(13), marginTop: spacing.xs },
    // 已完成记录：柔和绿底 + 低对比文字，视觉上退到次要层
    doneCard: { backgroundColor: c.doneBg, borderColor: c.doneBorder },
    doneTime: { color: c.doneText, fontSize: fs(15), fontWeight: '600' },
    doneName: { color: c.doneText, fontSize: fs(16), fontWeight: '600', marginTop: spacing.sm },
  });
}
