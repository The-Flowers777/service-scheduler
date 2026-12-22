import React, { useCallback, useMemo, useState } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Badge, Card, EmptyState, Loading, Screen, SectionTitle } from '../../../src/components/ui.tsx';
import { MonthCalendar } from '../../../src/components/MonthCalendar.tsx';
import { listActiveDateKeys, listAppointmentsOnDate, type AppointmentListItem } from '../../../src/dao/appointments.ts';
import { payStatusLabel } from '../../../src/domain/billing.ts';
import { useAppTheme } from '../../../src/hooks/useAppTheme.ts';
import { endOfDay, formatDate, formatTime, startOfDay, startOfMonth, endOfMonth } from '../../../src/utils/date.ts';

export default function TodayScreen() {
  const db = useSQLiteContext();
  const { c, fs, spacing } = useAppTheme();
  const s = useMemo(() => makeStyles(c, fs, spacing), [c, fs, spacing]);
  const [selectedDate, setSelectedDate] = useState(() => Date.now());
  const [month, setMonth] = useState(() => Date.now());
  const [markedDays, setMarkedDays] = useState<Set<string>>(new Set());
  const [rows, setRows] = useState<AppointmentListItem[]>([]);
  const [loading, setLoading] = useState(true);

  useFocusEffect(useCallback(() => {
    let active = true;
    setLoading(true);
    void Promise.all([
      listAppointmentsOnDate(db, startOfDay(selectedDate), endOfDay(selectedDate), 'time'),
      listActiveDateKeys(db, startOfMonth(month), endOfMonth(month)),
    ]).then(([data, keys]) => {
      if (!active) return;
      setRows(data);
      setMarkedDays(new Set(keys));
      setLoading(false);
    });
    return () => { active = false; };
  }, [db, selectedDate, month]));

  const handleSelectDate = (ts: number) => {
    setSelectedDate(ts);
    const d = new Date(ts);
    const m = new Date(month);
    if (d.getFullYear() !== m.getFullYear() || d.getMonth() !== m.getMonth()) setMonth(ts);
  };

  return (
    <Screen
      fab={
        <TouchableOpacity style={s.fabButton} onPress={() => router.push('/appointment/new')}>
          <Text style={s.fabText}>＋</Text>
        </TouchableOpacity>
      }
    >
      <MonthCalendar month={month} selectedDate={selectedDate} markedDays={markedDays} onMonthChange={setMonth} onSelectDate={handleSelectDate} />

      <SectionTitle>{formatDate(selectedDate)} 的预约{rows.length > 0 ? `（${rows.length}）` : ''}</SectionTitle>
      {loading ? <Loading /> : rows.length === 0 ? <EmptyState text="当天暂无预约，点右下角「＋」添加" /> : (
        rows.map((item) => {
          const payTone = item.pay_status === 'paid' ? 'success' : item.pay_status === 'due' ? 'warning' : 'neutral';
          return (
            <TouchableOpacity key={item.id} onPress={() => router.push(`/appointment/${item.id}`)}>
              <Card>
                <View style={s.timeRow}>
                  <Text style={s.time}>{formatTime(item.start_at)}</Text>
                  <Badge label={payStatusLabel(item.pay_status)} tone={payTone} />
                </View>
                <Text style={s.name}>{item.customer_name} · {item.service_type_name}</Text>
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
  });
}
