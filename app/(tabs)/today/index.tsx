import React, { useCallback, useMemo, useState } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Badge, Card, Chip, CollapsibleCard, EmptyState, Fab, Loading, Row, Screen, SectionTitle, callPhone } from '../../../src/components/ui.tsx';
import { MonthCalendar } from '../../../src/components/MonthCalendar.tsx';
import { completeVisit, deleteAppointment, deleteVisitOnly, listAppointmentsOnDate, listCalendarMarks, listDueAppointments, type AppointmentListItem } from '../../../src/dao/appointments.ts';
import { listVisitsInRange } from '../../../src/dao/serviceVisits.ts';
import type { ServiceVisit } from '../../../src/db/types.ts';
import type { DayMarkTone } from '../../../src/domain/calendarMarks.ts';
import { payStatusLabel } from '../../../src/domain/billing.ts';
import { isAppointmentCompleted, sortDayAppointments } from '../../../src/domain/listOrder.ts';
import { useAppTheme } from '../../../src/hooks/useAppTheme.ts';
import { seriesColor } from '../../../src/theme.ts';
import { dateKey, endOfDay, endOfMonth, formatDate, formatTime, startOfDay, startOfMonth, addMonths } from '../../../src/utils/date.ts';
import { formatCents } from '../../../src/utils/money.ts';

const WEEKDAY_NAMES = ['日', '一', '二', '三', '四', '五', '六'];

export default function TodayScreen() {
  const db = useSQLiteContext();
  const { c, fs, spacing, radius } = useAppTheme();
  const s = useMemo(() => makeStyles(c, fs, spacing, radius), [c, fs, spacing, radius]);
  const [selectedDate, setSelectedDate] = useState(() => Date.now());
  const [monthTs, setMonthTs] = useState(() => startOfMonth(Date.now()));
  const [markedDays, setMarkedDays] = useState<Set<string>>(new Set());
  const [dayTones, setDayTones] = useState<Record<string, DayMarkTone>>({});
  const [rows, setRows] = useState<AppointmentListItem[]>([]);
  const [dueRows, setDueRows] = useState<AppointmentListItem[]>([]);
  const [dayVisits, setDayVisits] = useState<Map<string, ServiceVisit>>(new Map());
  const [onlyTodo, setOnlyTodo] = useState(false);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(() => {
    let active = true;
    setLoading(true);
    void Promise.all([
      listAppointmentsOnDate(db, startOfDay(selectedDate), endOfDay(selectedDate)),
      listCalendarMarks(db, startOfMonth(monthTs), endOfMonth(monthTs)),
      listVisitsInRange(db, startOfDay(selectedDate), endOfDay(selectedDate)),
      listDueAppointments(db),
    ]).then(([data, tones, visits, due]) => {
      if (!active) return;
      setRows(sortDayAppointments(data));
      setDayTones(tones);
      setMarkedDays(new Set(Object.keys(tones)));
      const map = new Map<string, ServiceVisit>();
      for (const v of visits) if (!map.has(v.appointment_id)) map.set(v.appointment_id, v);
      setDayVisits(map);
      setDueRows(due);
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
        `${item.customer_name} · ${item.service_type_name} · ${formatDate(visit?.scheduled_at ?? item.start_at)}，删除后进入回收站，7 天内可恢复。`,
        [
          { text: '取消', style: 'cancel' },
          { text: '删除', style: 'destructive', onPress: deleteWhole },
        ],
      );
    }
  };

  /** 列表内一键完成当天上门；全部完成时直接引导收款，省去详情多步跳转。 */
  const handleComplete = (item: AppointmentListItem, visit: ServiceVisit) => {
    void completeVisit(db, visit.id).then((res) => {
      refresh();
      if (res.payStatus === 'due') {
        Alert.alert(
          '服务已全部完成',
          `${item.customer_name} 的预约已完成，应收 ${formatCents(item.price_cents * item.plan_count)}。现在去收款？`,
          [
            { text: '稍后收', style: 'cancel' },
            { text: '去收款', onPress: () => router.push(`/appointment/${item.id}`) },
          ],
        );
      }
    }).catch((error: unknown) => {
      Alert.alert('操作失败', error instanceof Error ? error.message : '请稍后重试');
    });
  };

  const selected = new Date(selectedDate);
  const isToday = new Date().toDateString() === selected.toDateString();
  const doneCount = rows.filter(isAppointmentCompleted).length;
  const progress = rows.length > 0 ? Math.round((doneCount / rows.length) * 100) : 0;
  const visibleRows = onlyTodo ? rows.filter((r) => !isAppointmentCompleted(r)) : rows;

  return (
    <Screen
      fab={
        <Fab
          label={`为 ${formatDate(selectedDate)} 记预约`}
          onPress={() => router.push({ pathname: '/appointment/new', params: { date: dateKey(selectedDate) } })}
        />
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
        dayTones={dayTones}
        onPrev={() => setMonthTs((v) => addMonths(v, -1))}
        onNext={() => setMonthTs((v) => addMonths(v, 1))}
        onToday={handleToday}
        onSelectDate={handleSelectDate}
      />

      <CollapsibleCard
        icon="cash-outline"
        title="待收款"
        subtitle={dueRows.length > 0
          ? `${dueRows.length} 笔 · ${formatCents(dueRows.reduce((sum, r) => sum + r.price_cents * r.plan_count, 0))}（点开收款）`
          : '暂无已完工待收款预约'}
      >
        {dueRows.length === 0 ? <Text style={s.meta}>服务全部完成后才会进入应收，服务中金额不计欠款。</Text> : dueRows.map((r) => (
          <TouchableOpacity key={r.id} style={s.dueRow} onPress={() => router.push(`/appointment/${r.id}`)} accessibilityRole="button">
            <View style={{ flex: 1 }}>
              <Text style={s.name}>{r.customer_name} · {r.service_type_name}</Text>
              <Text style={s.meta}>{formatDate(r.start_at)} · 共 {r.plan_count} 次</Text>
            </View>
            <Text style={s.dueAmount}>{formatCents(r.price_cents * r.plan_count)}</Text>
          </TouchableOpacity>
        ))}
      </CollapsibleCard>

      <SectionTitle icon="list-outline">{formatDate(selectedDate)} 预约清单</SectionTitle>
      {rows.length > 0 ? (
        <Card style={s.progressCard}>
          <Row style={s.progressRow}>
            <Text style={s.progressLabel}>当日进度：已完成 {doneCount} / {rows.length} 笔</Text>
            <Chip label={onlyTodo ? '仅看待办 ✓' : '仅看待办'} selected={onlyTodo} onPress={() => setOnlyTodo((v) => !v)} />
          </Row>
          <View style={s.progressBg}>
            <View style={[s.progressFill, { width: `${progress}%`, backgroundColor: c.success }]} />
          </View>
        </Card>
      ) : null}
      {loading ? <Loading /> : visibleRows.length === 0 ? (
        <EmptyState
          text={rows.length === 0 ? '当天暂无预约，点右下角「＋」添加' : '待办已全部完成'}
          icon={rows.length === 0 ? 'calendar-clear-outline' : 'checkmark-done-outline'}
        />
      ) : (
        visibleRows.map((item, idx) => {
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
                    {visit && visit.status === 'planned' && item.status !== 'cancelled' ? (
                      <TouchableOpacity style={[s.actionBtn, s.actionSuccess]} onPress={() => handleComplete(item, visit)} accessibilityRole="button">
                        <Ionicons name="checkmark-done-outline" size={fs(14)} color={c.success} />
                        <Text style={[s.actionText, { color: c.success }]}>完成</Text>
                      </TouchableOpacity>
                    ) : null}
                    {item.customer_phone ? (
                      <TouchableOpacity style={s.actionBtn} onPress={() => { void callPhone(item.customer_phone ?? ''); }} accessibilityRole="button">
                        <Ionicons name="call-outline" size={fs(14)} color={c.primary} />
                        <Text style={s.actionText}>拨打</Text>
                      </TouchableOpacity>
                    ) : null}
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
    actionSuccess: { backgroundColor: c.successSoft },
    actionText: { color: c.primary, fontSize: fs(12), fontWeight: '600' },
    dueRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: c.border },
    dueAmount: { color: c.warning, fontSize: fs(15), fontWeight: '700' },
    progressCard: { paddingVertical: spacing.sm, paddingHorizontal: spacing.md },
    progressRow: { justifyContent: 'space-between', marginBottom: 8 },
    progressLabel: { color: c.muted, fontSize: fs(12) },
    progressBg: { height: 6, borderRadius: 3, backgroundColor: c.surfaceAlt, overflow: 'hidden' },
    progressFill: { height: 6, borderRadius: 3 },
  });
}
