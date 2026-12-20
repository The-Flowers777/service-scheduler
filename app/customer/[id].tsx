import React, { useCallback, useState } from 'react';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { Alert, StyleSheet, Text, TouchableOpacity } from 'react-native';
import { Badge, Card, EmptyState, GhostButton, Loading, Row, Screen, SectionTitle } from '../../src/components/ui.tsx';
import { deleteCustomer, getCustomer, updateCustomer } from '../../src/dao/customers.ts';
import { listAppointments } from '../../src/dao/appointments.ts';
import type { AppointmentListItem } from '../../src/dao/appointments.ts';
import type { Customer } from '../../src/db/types.ts';
import { payStatusLabel } from '../../src/domain/billing.ts';
import { colors } from '../../src/theme.ts';
import { formatDate } from '../../src/utils/date.ts';

export default function CustomerDetailScreen() {
  const db = useSQLiteContext();
  const params = useLocalSearchParams<{ id: string }>();
  const id = String(params.id ?? '');
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [history, setHistory] = useState<AppointmentListItem[]>([]);

  const reload = useCallback(() => {
    void Promise.all([getCustomer(db, id), listAppointments(db, { customerId: id, sort: 'time' })]).then(([c, a]) => {
      setCustomer(c);
      setHistory(a);
    });
  }, [db, id]);

  useFocusEffect(useCallback(() => { reload(); return () => undefined; }, [reload]));

  if (!customer) return <Screen title="客户详情"><Loading /></Screen>;

  return (
    <Screen title="客户详情">
      <Card>
        <Text style={styles.name}>{customer.name}</Text>
        <Text style={styles.meta}>电话：{customer.phone || '未填'}</Text>
        <Text style={styles.meta}>地址：{customer.address || '未填'}</Text>
        <Text style={styles.meta}>路线序号：{customer.route_seq}</Text>
        {customer.note ? <Text style={styles.meta}>备注：{customer.note}</Text> : null}
        <Row>
          <GhostButton title="路线序号 +1" onPress={() => { void updateCustomer(db, id, { route_seq: customer.route_seq + 1 }).then(reload); }} />
        </Row>
      </Card>

      <SectionTitle>历史预约</SectionTitle>
      {history.length === 0 ? <EmptyState text="暂无预约记录" /> : history.map((a) => (
        <TouchableOpacity key={a.id} onPress={() => router.push(`/appointment/${a.id}`)}>
          <Card>
            <Row>
              <Text style={styles.rowTitle}>{formatDate(a.start_at)} · {a.service_type_name}</Text>
              <Badge label={payStatusLabel(a.pay_status)} tone={a.pay_status === 'paid' ? 'success' : a.pay_status === 'due' ? 'warning' : 'neutral'} />
            </Row>
          </Card>
        </TouchableOpacity>
      ))}

      <GhostButton title="删除客户" danger onPress={() => {
        Alert.alert('确认删除？', '仅当没有关联预约时可删除。', [
          { text: '返回' },
          { text: '确认删除', style: 'destructive', onPress: () => {
            void deleteCustomer(db, id).then(() => router.back()).catch((e: Error) => Alert.alert('无法删除', e.message));
          } },
        ]);
      }} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  name: { color: colors.text, fontSize: 18, fontWeight: '700' },
  meta: { color: colors.muted, fontSize: 13, marginTop: 6 },
  rowTitle: { color: colors.text, fontSize: 14, flex: 1 },
});
