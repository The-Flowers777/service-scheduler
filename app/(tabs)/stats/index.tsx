import React, { useCallback, useMemo, useState } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Card, Chip, CollapsibleCard, EmptyState, Loading, Row, Screen, SectionTitle } from '../../../src/components/ui.tsx';
import { listDueAppointments, type AppointmentListItem } from '../../../src/dao/appointments.ts';
import { aggregateStats } from '../../../src/dao/stats.ts';
import type { StatsResult } from '../../../src/domain/stats.ts';
import { buildStatsRange, STATS_PERIOD_OPTIONS, type StatsPeriodKey, type StatsRange } from '../../../src/domain/statsPeriod.ts';
import { useAppTheme } from '../../../src/hooks/useAppTheme.ts';
import { seriesColor } from '../../../src/theme.ts';
import { formatDate } from '../../../src/utils/date.ts';
import { formatCents } from '../../../src/utils/money.ts';

export default function StatsScreen() {
  const db = useSQLiteContext();
  const { c, fs, spacing, radius } = useAppTheme();
  const s = useMemo(() => makeStyles(c, fs, spacing, radius), [c, fs, spacing, radius]);
  const [period, setPeriod] = useState<StatsPeriodKey>('week');
  const [customFrom, setCustomFrom] = useState(() => formatDate(Date.now() - 6 * 86_400_000));
  const [customTo, setCustomTo] = useState(() => formatDate(Date.now()));
  const [stats, setStats] = useState<StatsResult | null>(null);
  const [dueRows, setDueRows] = useState<AppointmentListItem[]>([]);

  const range: StatsRange | null = useMemo(
    () => buildStatsRange(period, Date.now(), customFrom, customTo),
    [period, customFrom, customTo],
  );

  useFocusEffect(useCallback(() => {
    if (!range) { setStats(null); return; }
    let active = true;
    void Promise.all([
      aggregateStats(db, range.from, range.to),
      listDueAppointments(db),
    ]).then(([aggregated, due]) => {
      if (!active) return;
      setStats(aggregated);
      setDueRows(due);
    });
    return () => { active = false; };
  }, [db, range?.from, range?.to]));

  const pickDate = (which: 'from' | 'to') => {
    const current = which === 'from' ? customFrom : customTo;
    const parts = current.split('-').map(Number);
    const d = parts.length === 3 ? new Date(parts[0], parts[1] - 1, parts[2], 12) : new Date();
    DateTimePickerAndroid.open({
      mode: 'date',
      value: d,
      onChange: (event, date) => {
        if (event.type !== 'set' || !date) return;
        const text = formatDate(date.getTime());
        if (which === 'from') setCustomFrom(text);
        else setCustomTo(text);
      },
    });
  };

  const max = Math.max(1, ...(stats?.byType.map((t) => t.paidCents + t.dueCents) ?? [1]));
  const maxCustomer = Math.max(1, ...(stats?.byCustomer.map((t) => t.paidCents + t.dueCents) ?? [1]));
  const maxMonth = Math.max(1, ...(stats?.monthly.map((t) => t.paidCents + t.dueCents) ?? [1]));
  const dueTotal = dueRows.reduce((sum, r) => sum + r.price_cents * r.plan_count, 0);

  return (
    <Screen>
      <Row style={s.periodRow}>
        {STATS_PERIOD_OPTIONS.map((opt) => (
          <Chip
            key={opt.key}
            label={opt.label}
            icon={opt.icon}
            selected={period === opt.key}
            onPress={() => setPeriod(opt.key)}
          />
        ))}
      </Row>

      {period === 'custom' ? (
        <Card style={s.customCard}>
          <Text style={s.customHint}>选择自定义统计日期段</Text>
          <View style={s.customRow}>
            <TouchableOpacity style={s.dateBtn} onPress={() => pickDate('from')} accessibilityRole="button">
              <Ionicons name="calendar-outline" size={16} color={c.primary} />
              <Text style={s.dateBtnText}>{customFrom}</Text>
            </TouchableOpacity>
            <Text style={s.dateDash}>至</Text>
            <TouchableOpacity style={s.dateBtn} onPress={() => pickDate('to')} accessibilityRole="button">
              <Ionicons name="calendar-outline" size={16} color={c.primary} />
              <Text style={s.dateBtnText}>{customTo}</Text>
            </TouchableOpacity>
          </View>
          {!range ? <Text style={s.errorText}>起始日期不能晚于结束日期</Text> : null}
        </Card>
      ) : null}

      {!range || !stats ? <Loading /> : (
        <>
          <LinearGradient colors={[c.heroFrom, c.heroTo]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.hero}>
            <View style={s.heroTop}>
              <Ionicons name="bar-chart-outline" size={fs(16)} color="#D9E9F2" />
              <Text style={s.heroRange}>{range.label}</Text>
            </View>
            <View style={s.heroMetrics}>
              <View style={s.heroMetric}>
                <Text style={s.heroLabel}>已收</Text>
                <Text style={s.heroValue}>{formatCents(stats.paidCents)}</Text>
              </View>
              <View style={s.heroDivider} />
              <View style={s.heroMetric}>
                <Text style={s.heroLabel}>应收</Text>
                <Text style={s.heroValue}>{formatCents(stats.dueCents)}</Text>
              </View>
            </View>
            <Text style={s.heroFoot}>
              共 {stats.totalCount} 笔预约 · 服务中（未到期）{formatCents(stats.notDueCents)}
            </Text>
          </LinearGradient>

          <CollapsibleCard
            icon="cash-outline"
            title="待收款明细"
            subtitle={dueRows.length > 0 ? `${dueRows.length} 笔 · ${formatCents(dueTotal)}（点开去收款）` : '暂无已完工待收款'}
          >
            {dueRows.length === 0 ? <Text style={s.footnote}>服务全部完成后才会进入应收，服务中金额不计欠款。</Text> : dueRows.map((r) => (
              <TouchableOpacity key={r.id} style={s.dueRow} onPress={() => router.push(`/appointment/${r.id}`)} accessibilityRole="button">
                <View style={{ flex: 1 }}>
                  <Text style={s.typeName}>{r.customer_name} · {r.service_type_name}</Text>
                  <Text style={s.typeMeta}>{formatDate(r.start_at)} · 共 {r.plan_count} 次</Text>
                </View>
                <Text style={s.dueAmount}>{formatCents(r.price_cents * r.plan_count)}</Text>
              </TouchableOpacity>
            ))}
          </CollapsibleCard>

          <SectionTitle icon="pie-chart-outline">按服务类型</SectionTitle>
          {stats.byType.length === 0 ? <EmptyState text="该时间段内还没有预约数据" icon="bar-chart-outline" /> : stats.byType.map((t, idx) => {
            const color = seriesColor(c, idx);
            const width = Math.max(4, Math.round(((t.paidCents + t.dueCents) / max) * 100));
            return (
              <Card key={t.name} style={s.typeCard}>
                <View style={s.typeHeader}>
                  <View style={[s.typeDot, { backgroundColor: color }]} />
                  <Text style={s.typeName}>{t.name}</Text>
                  <Text style={s.typeCount}>{t.count} 笔</Text>
                </View>
                <View style={s.barBg}>
                  <View style={[s.barFill, { width: `${width}%`, backgroundColor: color }]} />
                </View>
                <Text style={s.typeMeta}>已收 {formatCents(t.paidCents)}　应收 {formatCents(t.dueCents)}</Text>
              </Card>
            );
          })}

          <SectionTitle icon="people-outline">按客户排行</SectionTitle>
          {stats.byCustomer.length === 0 ? <EmptyState text="暂无客户数据" icon="people-outline" /> : stats.byCustomer.slice(0, 8).map((t, idx) => {
            const color = seriesColor(c, idx);
            const width = Math.max(4, Math.round(((t.paidCents + t.dueCents) / maxCustomer) * 100));
            return (
              <Card key={t.name} style={s.typeCard}>
                <View style={s.typeHeader}>
                  <View style={[s.typeDot, { backgroundColor: color }]} />
                  <Text style={s.typeName}>{t.name}</Text>
                  <Text style={s.typeCount}>{t.count} 笔</Text>
                </View>
                <View style={s.barBg}>
                  <View style={[s.barFill, { width: `${width}%`, backgroundColor: color }]} />
                </View>
                <Text style={s.typeMeta}>已收 {formatCents(t.paidCents)}　应收 {formatCents(t.dueCents)}</Text>
              </Card>
            );
          })}

          <SectionTitle icon="trending-up-outline">月度趋势</SectionTitle>
          {stats.monthly.length === 0 ? <EmptyState text="暂无月度数据" icon="trending-up-outline" /> : stats.monthly.map((m, idx) => {
            const color = seriesColor(c, idx);
            const width = Math.max(4, Math.round(((m.paidCents + m.dueCents) / maxMonth) * 100));
            return (
              <Card key={m.month} style={s.typeCard}>
                <View style={s.typeHeader}>
                  <View style={[s.typeDot, { backgroundColor: color }]} />
                  <Text style={s.typeName}>{m.month}</Text>
                  <Text style={s.typeCount}>{m.count} 笔</Text>
                </View>
                <View style={s.barBg}>
                  <View style={[s.barFill, { width: `${width}%`, backgroundColor: color }]} />
                </View>
                <Text style={s.typeMeta}>已收 {formatCents(m.paidCents)}　应收 {formatCents(m.dueCents)}</Text>
              </Card>
            );
          })}
          <Text style={s.footnote}>
            统计口径：按预约首次上门日归属区间与月份（多天多次跨月不拆分到各上门月）；应收只计已全部完成待收款的预约，服务中金额不计欠款。
          </Text>
        </>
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
    periodRow: { gap: 6, marginBottom: spacing.sm },
    customCard: { padding: spacing.md },
    customHint: { color: c.muted, fontSize: fs(12), marginBottom: spacing.sm },
    customRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
    dateBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 9, borderRadius: radius.sm, backgroundColor: c.surfaceAlt, borderWidth: 1, borderColor: c.border },
    dateBtnText: { color: c.text, fontSize: fs(13), fontWeight: '600' },
    dateDash: { color: c.muted, fontSize: fs(13) },
    errorText: { color: c.danger, fontSize: fs(12), marginTop: spacing.sm },
    hero: { borderRadius: radius.lg, padding: spacing.lg, marginBottom: spacing.md },
    heroTop: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    heroRange: { color: '#D9E9F2', fontSize: fs(13), fontWeight: '500' },
    heroMetrics: { flexDirection: 'row', alignItems: 'center', marginTop: spacing.md },
    heroMetric: { flex: 1 },
    heroDivider: { width: 1, height: 46, backgroundColor: '#FFFFFF33', marginHorizontal: spacing.md },
    heroLabel: { color: '#D9E9F2', fontSize: fs(12) },
    heroValue: { color: '#FFFFFF', fontSize: fs(26), fontWeight: '700', marginTop: 2 },
    heroFoot: { color: '#D9E9F2', fontSize: fs(11), marginTop: spacing.md },
    typeCard: { padding: spacing.md },
    typeHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    typeDot: { width: 10, height: 10, borderRadius: 5 },
    typeName: { color: c.text, fontSize: fs(15), fontWeight: '600', flex: 1 },
    typeCount: { color: c.muted, fontSize: fs(12) },
    barBg: { height: 8, backgroundColor: c.surfaceAlt, borderRadius: 4, marginVertical: 10, overflow: 'hidden' },
    barFill: { height: 8, borderRadius: 4 },
    typeMeta: { color: c.muted, fontSize: fs(12) },
    dueRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: c.border },
    dueAmount: { color: c.warning, fontSize: fs(15), fontWeight: '700' },
    footnote: { color: c.muted, fontSize: fs(11), lineHeight: 16, marginTop: spacing.sm },
  });
}
