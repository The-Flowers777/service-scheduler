import React, { useCallback, useState } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Badge, Card, EmptyState, Loading, Screen, SectionTitle } from '../../../src/components/ui.tsx';
import { MonthCalendar } from '../../../src/components/MonthCalendar.tsx';
import { listActiveDateKeys, listAppointmentsOnDate, type AppointmentListItem } from '../../../src/dao/appointments.ts';
import { payStatusLabel } from '../../../src/domain/billing.ts';
import { colors, radius, spacing } from '../../../src/theme.ts';
import { endOfDay, formatDate, formatTime, startOfDay, startOfMonth, endOfMonth } from '../../../src/utils/date.ts';


export default function TodayScreen() {
  const db = useSQLiteContext();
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
        <TouchableOpacity style={styles.fabButton} onPress={() => router.push('/appointment/new')}>
          <Text style={styles.fabText}>＋</Text>
        </TouchableOpacity>
      }
    >
      <MonthCalendar
        month={month}
        selectedDate={selectedDate}
        markedDays={markedDays}
        onMonthChange={setMonth}
        onSelectDate={handleSelectDate}
      />

      <SectionTitle>{formatDate(selectedDate)} 的预约{rows.length > 0 ? `（${rows.length}）` : ''}</SectionTitle>
      {loading ? <Loading /> : rows.length === 0 ? <EmptyState text="当天暂无预约，点右下角「＋」添加" /> : (
        rows.map((item) => {
          const payTone = item.pay_status === 'paid' ? 'success' : item.pay_status === 'due' ? 'warning' : 'neutral';
          return (
            <TouchableOpacity key={item.id} onPress={() => router.push(`/appointment/${item.id}`)}>
              <Card>
                <View style={styles.timeRow}>
                  <Text style={styles.time}>{formatTime(item.start_at)}</Text>
                  <Badge label={payStatusLabel(item.pay_status)} tone={payTone} />
                </View>
                <Text style={styles.name}>{item.customer_name} · {item.service_type_name}</Text>
                <Text style={styles.meta}>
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

const styles = StyleSheet.create({
  fabButton: { width: 56, height: 56, borderRadius: 28, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  fabText: { color: '#FFFFFF', fontSize: 30, lineHeight: 32, fontWeight: '400' },
  timeRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  time: { color: colors.primary, fontSize: 15, fontWeight: '600' },
  name: { color: colors.text, fontSize: 16, fontWeight: '600', marginTop: spacing.sm },
  meta: { color: colors.muted, fontSize: 13, marginTop: spacing.xs },
});
