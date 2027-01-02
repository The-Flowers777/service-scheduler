import React, { useCallback, useMemo, useState } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Badge, Card, EmptyState, Loading, Screen, SectionTitle } from '../../../src/components/ui.tsx';
import { MonthCalendar } from '../../../src/components/MonthCalendar.tsx';
import { deleteAppointment, deleteVisitOnly, listActiveDateKeys, listAppointmentsOnDate, type AppointmentListItem } from '../../../src/dao/appointments.ts';
import { listVisitsInRange } from '../../../src/dao/serviceVisits.ts';
import type { ServiceVisit } from '../../../src/db/types.ts';
import { payStatusLabel } from '../../../src/domain/billing.ts';
import { isAppointmentCompleted, sortDayAppointments } from '../../../src/domain/listOrder.ts';
import { useAppTheme } from '../../../src/hooks/useAppTheme.ts';
import { seriesColor } from '../../../src/theme.ts';
import { dateKey, endOfDay, endOfMonth, formatDate, formatTime, startOfDay, startOfMonth, addMonths } from '../../../src/utils/date.ts';

const WEEKDAY_NAMES = ['日', '一', '二', '三', '四', '五', '六'];

export default function TodayScreen() {
  const db = useSQLiteContext();
  const { c, fs, spacing, radius } = useAppTheme();
  const s = useMemo(() => makeStyles(c, fs, spacing, radius), [c, fs, spacing, radius]);
  const [selectedDate, setSelectedDate] = useState(() => Date.now());
  const [monthTs, setMonthTs] = useState(() => startOfMonth(Date.now()));
  const [markedDays, setMarkedDays] = useState<Set<string>>(new Set());
  const [rows, setRows] = useState<AppointmentListItem[]>([]);
  const [dayVisits, setDayVisits] = useState<Map<string, ServiceVisit>>(new Map());
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(() => {
    let active = true;
    setLoading(true);
    void Promise.all([
      listAppointmentsOnDate(db, startOfDay(selectedDate), endOfDay(selectedDate)),
      listActiveDateKeys(db, startOfMonth(monthTs), endOfMonth(monthTs)),
      listVisitsInRange(db, startOfDay(selectedDate), endOfDay(selectedDate)),
    ]).then(([data, keys, visits]) => {
      if (!active) return;
      setRows(sortDayAppointments(data));
      setMarkedDays(new Set(keys));
      const map = new Map<string, ServiceVisit>();
      for (const v of visits) if (!map.has(v.appointment_id)) map.set(v.appointment_id, v);
      setDayVisits(map);
      setLoading(false);
    });
    return () => { active = false; };
  }, [db, selectedDate, monthTs]);

  useFocusEffect(useCallback(() => refresh(), [refresh]));

  const handleSelectDate = (ts: number, inMonth: boolean) => {
    setSelectedDate(ts);
    if (!inMonth) setMonthTs(startOfMonth(ts));
  };

  const handleToday = () => {
    const now = Date.now();
    setSelectedDate(now);
    setMonthTs(startOfMonth(now));
  };

  const handleDelete = (item: AppointmentListItem) => {
    const visit = dayVisits.get(item.id);
    const errAlert = (error: unknown) => {
      Alert.alert('无法删除', error instanceof Error ? error.message : '操作失败，请重试');
      refresh();
    };
    const deleteWhole = () => {
      void deleteAppointment(db, item.id).then(refresh).catch(errAlert);
    };
    const deleteOne = () => {
      if (!visit) return;
      void deleteVisitOnly(db, visit.id).then(refresh).catch(errAlert);
    };
    if (item.mode === 'multi' && item.plan_count > 1 && visit) {
      Alert.alert(
        '删除哪一部分？',
        `${item.customer_name} 的预约共 ${item.plan_count} 次上门，本次是第 ${visit.visit_seq} 次。请选择删除范围：`,
        [
          { text: '取消', style: 'cancel' },
          { text: '仅删本次', style: 'destructive', onPress: deleteOne },
          { text: `删除整笔（全部 ${item.plan_count} 次）`, style: 'destructive', onPress: deleteWhole },
        ],
      );
    } else {
      Alert.alert(
        '删除这条预约？',
        `${item.customer_name} · ${item.service_type_name} · ${formatDate(visit?.scheduled_at ?? item.start_at)}，删除后不可恢复。`,
        [
          { text: '取消', style: 'cancel' },
          { text: '删除', style: 'destructive', onPress: deleteWhole },
        ],
      );
    }
  };

  const selected = new Date(selectedDate);
  const isToday = new Date().toDateString() === selected.toDateString();

  return (
    <Screen
      fab={
        <TouchableOpacity
          style={s.fab}
          onPress={() => router.push({ pathname: '/appointment/new', params: { date: dateKey(selectedDate) } })}
          accessibilityRole="button"
          accessibilityLabel={`为 ${formatDate(selectedDate)} 记预约`}
        >
          <LinearGradient colors={[c.primary, c.primaryEnd]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.fabInner}>
            <Ionicons name="add" size={30} color={c.onPrimary} />
          </LinearGradient>
        </TouchableOpacity>
      }
    >
      <LinearGradient colors={[c.heroFrom, c.heroTo]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.hero}>
        <View style={s.heroMain}>
          <Text style={s.heroDate}>{selected.getMonth() + 1} 月 {selected.getDate()} 日</Text>
          <Text style={s.heroSub}>
            {formatDate(selectedDate)} · 星期{WEEKDAY_NAMES[selected.getDay()]}
            {isToday ? ' · 今天' : ''}
          </Text>
        </View>
        <View style={s.heroCount}>
          <Text style={s.heroCountNum}>{rows.length}</Text>
          <Text style={s.heroCountLabel}>笔预约</Text>
        </View>
      </LinearGradient>

      <MonthCalendar
        monthTs={monthTs}
        selectedDate={selectedDate}
        markedDays={markedDays}
        onPrev={() => setMonthTs((v) => addMonths(v, -1))}
        onNext={() => setMonthTs((v) => addMonths(v, 1))}
        onToday={handleToday}
        onSelectDate={handleSelectDate}
      />

      <SectionTitle icon="list-outline">{formatDate(selectedDate)} 预约清单</SectionTitle>
      {loading ? <Loading /> : rows.length === 0 ? <EmptyState text="当天暂无预约，点右下角「＋」添加" /> : (
        rows.map((item, idx) => {
          const done = isAppointmentCompleted(item);
          const visit = dayVisits.get(item.id);
          const displayTime = visit?.scheduled_at ?? item.start_at;
          const accent = done ? c.success : seriesColor(c, idx);
          const payTone = done ? 'success' : item.pay_status === 'due' ? 'warning' : 'primary';
          const badgeLabel = done ? (item.pay_status === 'paid' ? '已收 · 完成' : '已完成') : payStatusLabel(item.pay_status);
          return (
            <Card key={item.id} style={done ? s.doneCard : undefined}>
              <View style={s.itemRow}>
                <View style={[s.accentBar, { backgroundColor: accent }]} />
                <View style={s.itemBody}>
                  <TouchableOpacity onPress={() => router.push(`/appointment/${item.id}`)} accessibilityRole="button">
                    <View style={s.timeRow}>
                      <View style={s.timeWrap}>
                        <Ionicons name={done ? 'checkmark-circle' : 'time-outline'} size={fs(15)} color={accent} />
                        <Text style={done ? s.doneTime : s.time}>{formatTime(displayTime)}</Text>
                      </View>
                      <Badge label={badgeLabel} tone={payTone} />
                    </View>
                    <Text style={done ? s.doneName : s.name}>{item.customer_name} · {item.service_type_name}</Text>
                    <Text style={s.meta}>
                      {item.mode === 'multi' ? `共 ${item.plan_count} 次，已完成 ${item.used_count} 次` : '单次服务'}
                      {visit && item.mode === 'multi' ? ` · 本次第 ${visit.visit_seq} 次` : ''}
                      {item.customer_address ? `　|　${item.customer_address}` : ''}
                    </Text>
                  </TouchableOpacity>
                  <View style={s.actions}>
                    <TouchableOpacity style={s.actionBtn} onPress={() => router.push({ pathname: '/appointment/edit', params: { id: item.id } })} accessibilityRole="button">
                      <Ionicons name="create-outline" size={fs(14)} color={c.primary} />
                      <Text style={s.actionText}>修改</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={[s.actionBtn, s.actionDanger]} onPress={() => handleDelete(item)} accessibilityRole="button">
                      <Ionicons name="trash-outline" size={fs(14)} color={c.danger} />
                      <Text style={[s.actionText, { color: c.danger }]}>删除</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              </View>
            </Card>
          );
        })
      )}
    </Screen>
  );
}

function makeStyles(
  c: ReturnType<typeof useAppTheme>['c'],
  fs: (n: number) => number,
  spacing: { xs: number; sm: number; md: number; lg: number; xl: number },
  radius: { sm: number; md: number; lg: number },
) {
  return StyleSheet.create({
    hero: { borderRadius: radius.lg, padding: spacing.lg, marginBottom: spacing.md, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    heroMain: { flex: 1 },
    heroDate: { color: '#FFFFFF', fontSize: fs(24), fontWeight: '700' },
    heroSub: { color: '#D9E9F2', fontSize: fs(12), marginTop: 4 },
    heroCount: { alignItems: 'center', paddingLeft: spacing.lg, borderLeftWidth: 1, borderLeftColor: '#FFFFFF33' },
    heroCountNum: { color: '#FFFFFF', fontSize: fs(28), fontWeight: '700' },
    heroCountLabel: { color: '#D9E9F2', fontSize: fs(11) },
    fab: { width: 56, height: 56, borderRadius: 28, overflow: 'hidden', shadowColor: c.shadow, shadowOpacity: 0.25, shadowOffset: { width: 0, height: 4 }, shadowRadius: 10, elevation: 6 },
    fabInner: { width: 56, height: 56, alignItems: 'center', justifyContent: 'center' },
    itemRow: { flexDirection: 'row', gap: spacing.sm },
    accentBar: { width: 4, borderRadius: 2, alignSelf: 'stretch' },
    itemBody: { flex: 1 },
    timeRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    timeWrap: { flexDirection: 'row', alignItems: 'center', gap: 5 },
    time: { color: c.primary, fontSize: fs(16), fontWeight: '700' },
    name: { color: c.text, fontSize: fs(16), fontWeight: '600', marginTop: spacing.xs },
    meta: { color: c.muted, fontSize: fs(12), marginTop: 3 },
    doneCard: { backgroundColor: c.doneBg, borderColor: c.doneBorder },
    doneTime: { color: c.doneText, fontSize: fs(16), fontWeight: '600' },
    doneName: { color: c.doneText, fontSize: fs(16), fontWeight: '600', marginTop: spacing.xs },
    actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.sm, marginTop: spacing.sm, paddingTop: spacing.sm, borderTopWidth: 1, borderTopColor: c.border },
    actionBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.sm, backgroundColor: c.surfaceAlt },
    actionDanger: { backgroundColor: c.dangerSoft },
    actionText: { color: c.primary, fontSize: fs(12), fontWeight: '600' },
  });
}
