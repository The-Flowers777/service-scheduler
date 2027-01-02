import React, { useCallback, useMemo, useState } from 'react';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { Alert, StyleSheet, Text, TouchableOpacity } from 'react-native';
import { Badge, Card, EmptyState, Field, GhostButton, Loading, PhoneLink, PrimaryButton, Row, Screen, SectionTitle } from '../../src/components/ui.tsx';
import { cancelAppointment, completeVisit, getAppointmentDetail, markPaid, skipVisit } from '../../src/dao/appointments.ts';
import type { AppointmentDetail } from '../../src/db/types.ts';
import { canCollect, dueAmountCents, payStatusLabel } from '../../src/domain/billing.ts';
import { useAppTheme } from '../../src/hooks/useAppTheme.ts';
import { formatDateTime } from '../../src/utils/date.ts';
import { formatCents, yuanToCents } from '../../src/utils/money.ts';

const statusLabel: Record<string, string> = {
  planned: '待服务', in_progress: '进行中', done: '已完成', cancelled: '已取消', rescheduled: '已改期',
};

export default function AppointmentDetailScreen() {
  const db = useSQLiteContext();
  const { c, fs } = useAppTheme();
  const s = useMemo(() => makeStyles(c, fs), [c, fs]);
  const params = useLocalSearchParams<{ id: string }>();
  const id = String(params.id ?? '');
  const [detail, setDetail] = useState<AppointmentDetail | null>(null);
  const [paidInput, setPaidInput] = useState('');

  const reload = useCallback(() => {
    void getAppointmentDetail(db, id).then((data) => {
      setDetail(data);
      if (data) setPaidInput((dueAmountCents(data) / 100).toFixed(2));
    });
  }, [db, id]);

  useFocusEffect(useCallback(() => { reload(); return () => undefined; }, [reload]));

  if (!detail) return <Screen back><Loading /></Screen>;

  const due = dueAmountCents(detail);
  const payTone = detail.pay_status === 'paid' ? 'success' : detail.pay_status === 'due' ? 'warning' : 'neutral';

  return (
    <Screen back>
      <Card>
        <Row>
          <Text style={s.title}>{detail.customer_name} · {detail.service_type_name}</Text>
          <Badge label={statusLabel[detail.status] ?? detail.status} tone="primary" />
          <Badge label={payStatusLabel(detail.pay_status)} tone={payTone} />
        </Row>
        <Text style={s.meta}>首次上门：{formatDateTime(detail.start_at)}</Text>
        {detail.customer_address ? <Text style={s.meta}>地址：{detail.customer_address}</Text> : null}
        <PhoneLink phone={detail.customer_phone} label={detail.customer_phone ? `电话：${detail.customer_phone}（点击拨打）` : undefined} style={s.meta} />
        <Text style={s.meta}>计划 {detail.plan_count} 次，已完成 {detail.used_count} 次；单价 {formatCents(detail.price_cents)}</Text>
        {detail.note ? <Text style={s.meta}>备注：{detail.note}</Text> : null}
      </Card>

      <SectionTitle>服务记录</SectionTitle>
      {detail.visits.length === 0 ? <EmptyState text="暂无服务记录" /> : detail.visits.map((visit) => (
        <Card key={visit.id}>
          <TouchableOpacity onPress={() => router.push(`/visit/${visit.id}`)}>
            <Row>
              <Text style={s.visitTitle}>第 {visit.visit_seq} 次 · {formatDateTime(visit.scheduled_at)}</Text>
              <Badge label={visit.status === 'done' ? '已完成' : visit.status === 'skipped' ? '已跳过' : '待服务'} tone={visit.status === 'done' ? 'success' : visit.status === 'skipped' ? 'danger' : 'neutral'} />
            </Row>
          </TouchableOpacity>
          {visit.status === 'planned' ? (
            <Row>
              <GhostButton title="标记完成" onPress={() => { void completeVisit(db, visit.id).then(reload); }} />
              <GhostButton title="跳过" onPress={() => { void skipVisit(db, visit.id).then(reload); }} />
            </Row>
          ) : null}
        </Card>
      ))}

      <SectionTitle>收费</SectionTitle>
      <Card>
        {detail.pay_status === 'paid' ? (
          <Text style={s.paid}>已收 {formatCents(detail.paid_cents ?? due)} · {formatDateTime(detail.paid_at)}</Text>
        ) : canCollect(detail.pay_status) ? (
          <>
            <Text style={s.dueText}>服务全部完成，应收 {formatCents(due)}</Text>
            <Field label="实收金额（元，可抹零或修改）" value={paidInput} onChangeText={setPaidInput} keyboardType="numeric" />
            <PrimaryButton title="确认收款" onPress={() => { void markPaid(db, detail.id, yuanToCents(Number(paidInput) || 0)).then(reload); }} />
          </>
        ) : (
          <Text style={s.meta}>服务尚未全部完成，暂不收费（未到期不计入应收）。</Text>
        )}
      </Card>

      <GhostButton title="取消预约" danger onPress={() => {
        Alert.alert('确认取消？', '已发生的服务记录会保留。', [
          { text: '返回' },
          { text: '确认取消', style: 'destructive', onPress: () => { void cancelAppointment(db, detail.id).then(reload); } },
        ]);
      }} />
    </Screen>
  );
}

function makeStyles(c: ReturnType<typeof useAppTheme>['c'], fs: (n: number) => number) {
  return StyleSheet.create({
    title: { color: c.text, fontSize: fs(17), fontWeight: '700', flex: 1 },
    meta: { color: c.muted, fontSize: fs(13), marginTop: 6 },
    visitTitle: { color: c.text, fontSize: fs(14), fontWeight: '600', flex: 1 },
    dueText: { color: c.warning, fontSize: fs(15), fontWeight: '600', marginBottom: 12 },
    paid: { color: c.success, fontSize: fs(15), fontWeight: '600' },
  });
}
