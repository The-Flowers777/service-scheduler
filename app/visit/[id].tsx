import React, { useCallback, useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { StyleSheet, Text } from 'react-native';
import { Badge, Card, Field, GhostButton, Loading, Row, Screen, SectionTitle } from '../../src/components/ui.tsx';
import { completeVisit, getAppointmentDetail, skipVisit } from '../../src/dao/appointments.ts';
import { getVisit, rescheduleVisit, updateVisitNote } from '../../src/dao/serviceVisits.ts';
import type { AppointmentDetail, ServiceVisit } from '../../src/db/types.ts';
import { colors } from '../../src/theme.ts';
import { addDays, formatDateTime } from '../../src/utils/date.ts';

export default function VisitScreen() {
  const db = useSQLiteContext();
  const params = useLocalSearchParams<{ id: string }>();
  const id = String(params.id ?? '');
  const [visit, setVisit] = useState<ServiceVisit | null>(null);
  const [appointment, setAppointment] = useState<AppointmentDetail | null>(null);
  const [note, setNote] = useState('');

  const reload = useCallback(() => {
    void getVisit(db, id).then(async (v) => {
      setVisit(v);
      setNote(v?.note ?? '');
      if (v) {
        const detail = await getAppointmentDetail(db, v.appointment_id);
        setAppointment(detail);
      }
    });
  }, [db, id]);

  React.useEffect(() => { reload(); }, [reload]);

  if (!visit) return <Screen title="服务记录"><Loading /></Screen>;

  return (
    <Screen title="服务记录">
      <Card>
        <Row>
          <Text style={styles.title}>第 {visit.visit_seq} 次上门</Text>
          <Badge label={visit.status === 'done' ? '已完成' : visit.status === 'skipped' ? '已跳过' : '待服务'} tone={visit.status === 'done' ? 'success' : visit.status === 'skipped' ? 'danger' : 'neutral'} />
        </Row>
        <Text style={styles.meta}>计划时间：{formatDateTime(visit.scheduled_at)}</Text>
        {appointment ? <Text style={styles.meta}>客户：{appointment.customer_name} · {appointment.service_type_name}</Text> : null}
        {visit.actual_start ? <Text style={styles.meta}>实际开始：{formatDateTime(visit.actual_start)}</Text> : null}
      </Card>

      <SectionTitle>服务备注</SectionTitle>
      <Card>
        <Field label="本次服务情况" value={note} onChangeText={setNote} multiline />
        <GhostButton title="保存备注" onPress={() => { void updateVisitNote(db, id, note).then(reload); }} />
      </Card>

      {visit.status === 'planned' ? (
        <Card>
          <Row>
            <GhostButton title="标记完成" onPress={() => { void completeVisit(db, id, { note }).then(reload); }} />
            <GhostButton title="跳过" onPress={() => { void skipVisit(db, id, note).then(reload); }} />
            <GhostButton title="改期到明天" onPress={() => { void rescheduleVisit(db, id, addDays(visit.scheduled_at, 1)).then(reload); }} />
          </Row>
        </Card>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { color: colors.text, fontSize: 17, fontWeight: '700', flex: 1 },
  meta: { color: colors.muted, fontSize: 13, marginTop: 6 },
});
