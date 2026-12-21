import React, { useCallback, useState } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { StyleSheet, Text, TouchableOpacity } from 'react-native';
import { Badge, Card, Chip, EmptyState, Loading, Row, Screen, SectionTitle } from '../../../src/components/ui.tsx';
import { MonthCalendar } from '../../../src/components/MonthCalendar.tsx';
import { listActiveDateKeys, listAppointmentsOnDate, type AppointmentListItem } from '../../../src/dao/appointments.ts';
import { payStatusLabel } from '../../../src/domain/billing.ts';
import { useUIStore } from '../../../src/store/ui.ts';
import { colors, radius, spacing } from '../../../src/theme.ts';
import { endOfDay, formatDate, formatTime, startOfDay, startOfMonth, endOfMonth } from '../../../src/utils/date.ts';

export default function TodayScreen() {
  const db = useSQLiteContext();
  const sortMode = useUIStore((s) => s.sortMode);
  const setSortMode = useUIStore((s) => s.setSortMode);
  const [selectedDate, setSelectedDate] = useState(() => Date.now());
  const [month, setMonth] = useState(() => Date.now());
  const [markedDays, setMarkedDays] = useState<Set<string>>(new Set());
  const [rows, setRows] = useState<AppointmentListItem[]>([]);
  const [loading, setLoading] = useState(true);

  useFocusEffect(useCallback(() => {
    let active = true;
    setLoading(true);
    void Promise.all([
      listAppointmentsOnDate(db, startOfDay(selectedDate), endOfDay(selectedDate), sortMode),
      listActiveDateKeys(db, startOfMonth(month), endOfMonth(month)),
    ]).then(([data, keys]) => {
      if (!active) return;
      setRows(data);
      setMarkedDays(new Set(keys));
      setLoading(false);
    });
    return () => { active = false; };
  }, [db, selectedDate, month, sortMode]));

  const handleSelectDate = (ts: number) => {
    setSelectedDate(ts);
    const d = new Date(ts);
    const m = new Date(month);
    if (d.getFullYear() !== m.getFullYear() || d.getMonth() !== m.getMonth()) setMonth(ts);
  };

  return (
    <Screen
      title="预约日历"
      action={
        <TouchableOpacity style={styles.addButton} onPress={() => router.push('/appointment/new')}>
          <Text style={styles.addText}>＋ 记预约</Text>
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

      <SectionTitle>排序方式</SectionTitle>
      <Row>
        <Chip label="按时间" selected={sortMode === 'time'} onPress={() => setSortMode('time')} />
        <Chip label="按路线序号" selected={sortMode === 'route'} onPress={() => setSortMode('route')} />
      </Row>

      <SectionTitle>{formatDate(selectedDate)} 的预约{rows.length > 0 ? `（${rows.length}）` : ''}</SectionTitle>
      {loading ? <Loading /> : rows.length === 0 ? <EmptyState text="当天暂无预约，点右上角「记预约」添加" /> : (
        rows.map((item) => {
          const payTone = item.pay_status === 'paid' ? 'success' : item.pay_status === 'due' ? 'warning' : 'neutral';
          return (
            <TouchableOpacity key={item.id} onPress={() => router.push(`/appointment/${item.id}`)}>
              <Card>
                <Row>
                  <Text style={styles.time}>{formatDate(item.start_at)} {formatTime(item.start_at)}</Text>
                  <Badge label={payStatusLabel(item.pay_status)} tone={payTone} />
                </Row>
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
  addButton: { backgroundColor: colors.primary, borderRadius: radius.sm, paddingHorizontal: 14, paddingVertical: 9 },
  addText: { color: '#FFFFFF', fontWeight: '600', fontSize: 14 },
  time: { color: colors.primary, fontSize: 14, fontWeight: '600', marginRight: spacing.sm },
  name: { color: colors.text, fontSize: 16, fontWeight: '600', marginTop: spacing.sm },
  meta: { color: colors.muted, fontSize: 13, marginTop: spacing.xs },
});
