import React, { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { StyleSheet, Text, View } from 'react-native';
import { Card, EmptyState, Loading, Screen, SectionTitle } from '../../../src/components/ui.tsx';
import { listAppointments } from '../../../src/dao/appointments.ts';
import { computeStats, type StatsResult } from '../../../src/domain/stats.ts';
import { colors, radius, spacing } from '../../../src/theme.ts';
import { formatCents } from '../../../src/utils/money.ts';

export default function StatsScreen() {
  const db = useSQLiteContext();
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

  if (!stats) return <Screen title="计费统计"><Loading /></Screen>;

  const max = Math.max(1, ...stats.byType.map((t) => t.paidCents + t.dueCents));

  return (
    <Screen title="计费统计">
      <SectionTitle>总览</SectionTitle>
      <Card>
        <View style={styles.metric}><Text style={styles.label}>已收</Text><Text style={[styles.value, { color: colors.success }]}>{formatCents(stats.paidCents)}</Text></View>
        <View style={styles.metric}><Text style={styles.label}>应收</Text><Text style={[styles.value, { color: colors.warning }]}>{formatCents(stats.dueCents)}</Text></View>
        <View style={styles.metric}><Text style={styles.label}>服务中（未到期，不计欠款）</Text><Text style={styles.valueSmall}>{formatCents(stats.notDueCents)}</Text></View>
        <Text style={styles.footnote}>共 {stats.totalCount} 笔预约</Text>
      </Card>
      <SectionTitle>按服务类型</SectionTitle>
      {stats.byType.length === 0 ? <EmptyState text="还没有预约数据" /> : stats.byType.map((t) => (
        <Card key={t.name}>
          <Text style={styles.typeName}>{t.name} · {t.count} 笔</Text>
          <View style={styles.barBg}>
            <View style={[styles.barFill, { width: `${Math.round(((t.paidCents + t.dueCents) / max) * 100)}%` }]} />
          </View>
          <Text style={styles.typeMeta}>已收 {formatCents(t.paidCents)}　应收 {formatCents(t.dueCents)}</Text>
        </Card>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  metric: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 10 },
  label: { color: colors.muted, fontSize: 14 },
  value: { fontSize: 20, fontWeight: '700' },
  valueSmall: { fontSize: 16, color: colors.text },
  footnote: { color: colors.muted, fontSize: 12, marginTop: spacing.sm },
  typeName: { color: colors.text, fontSize: 15, fontWeight: '600' },
  barBg: { height: 8, backgroundColor: colors.surfaceAlt, borderRadius: radius.sm, marginVertical: 10, overflow: 'hidden' },
  barFill: { height: 8, backgroundColor: colors.primary },
  typeMeta: { color: colors.muted, fontSize: 13 },
});
