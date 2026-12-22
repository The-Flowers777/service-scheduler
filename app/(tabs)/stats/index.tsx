import React, { useCallback, useMemo, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { StyleSheet, Text, View } from 'react-native';
import { Card, EmptyState, Loading, Screen, SectionTitle } from '../../../src/components/ui.tsx';
import { listAppointments } from '../../../src/dao/appointments.ts';
import { computeStats, type StatsResult } from '../../../src/domain/stats.ts';
import { useAppTheme } from '../../../src/hooks/useAppTheme.ts';
import { formatCents } from '../../../src/utils/money.ts';

export default function StatsScreen() {
  const db = useSQLiteContext();
  const { c, fs, spacing, radius } = useAppTheme();
  const s = useMemo(() => makeStyles(c, fs, spacing, radius), [c, fs, spacing, radius]);
  const [stats, setStats] = useState<StatsResult | null>(null);

  useFocusEffect(useCallback(() => {
    let active = true;
    void listAppointments(db, { limit: 5000 }).then((rows) => {
      if (!active) return;
      setStats(computeStats(rows.map((r) => ({
        service_type_name: r.service_type_name,
        price_cents: r.price_cents,
        plan_count: r.plan_count,
        pay_status: r.pay_status,
        paid_cents: r.paid_cents,
      }))));
    });
    return () => { active = false; };
  }, [db]));

  if (!stats) return <Screen><Loading /></Screen>;

  const max = Math.max(1, ...stats.byType.map((t) => t.paidCents + t.dueCents));

  return (
    <Screen>
      <SectionTitle>总览</SectionTitle>
      <Card>
        <View style={s.metric}><Text style={s.label}>已收</Text><Text style={[s.value, { color: c.success }]}>{formatCents(stats.paidCents)}</Text></View>
        <View style={s.metric}><Text style={s.label}>应收</Text><Text style={[s.value, { color: c.warning }]}>{formatCents(stats.dueCents)}</Text></View>
        <View style={s.metric}><Text style={s.label}>服务中（未到期，不计欠款）</Text><Text style={s.valueSmall}>{formatCents(stats.notDueCents)}</Text></View>
        <Text style={s.footnote}>共 {stats.totalCount} 笔预约</Text>
      </Card>
      <SectionTitle>按服务类型</SectionTitle>
      {stats.byType.length === 0 ? <EmptyState text="还没有预约数据" /> : stats.byType.map((t) => (
        <Card key={t.name}>
          <Text style={s.typeName}>{t.name} · {t.count} 笔</Text>
          <View style={s.barBg}>
            <View style={[s.barFill, { width: `${Math.round(((t.paidCents + t.dueCents) / max) * 100)}%` }]} />
          </View>
          <Text style={s.typeMeta}>已收 {formatCents(t.paidCents)}　应收 {formatCents(t.dueCents)}</Text>
        </Card>
      ))}
    </Screen>
  );
}

function makeStyles(c: ReturnType<typeof useAppTheme>['c'], fs: (n: number) => number, spacing: { xs: number; sm: number; md: number; lg: number; xl: number }, radius: { sm: number; md: number; lg: number }) {
  return StyleSheet.create({
    metric: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 10 },
    label: { color: c.muted, fontSize: fs(14) },
    value: { fontSize: fs(20), fontWeight: '700' },
    valueSmall: { fontSize: fs(16), color: c.text },
    footnote: { color: c.muted, fontSize: fs(12), marginTop: spacing.sm },
    typeName: { color: c.text, fontSize: fs(15), fontWeight: '600' },
    barBg: { height: 8, backgroundColor: c.surfaceAlt, borderRadius: radius.sm, marginVertical: 10, overflow: 'hidden' },
    barFill: { height: 8, backgroundColor: c.primary },
    typeMeta: { color: c.muted, fontSize: fs(13) },
  });
}
