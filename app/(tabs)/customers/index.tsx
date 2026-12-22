import React, { useCallback, useState } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { StyleSheet, Text, TouchableOpacity } from 'react-native';
import { Card, EmptyState, Field, Loading, Screen } from '../../../src/components/ui.tsx';
import { listCustomers } from '../../../src/dao/customers.ts';
import type { Customer } from '../../../src/db/types.ts';
import { colors } from '../../../src/theme.ts';

export default function CustomersScreen() {
  const db = useSQLiteContext();
  const [search, setSearch] = useState('');
  const [rows, setRows] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);

  useFocusEffect(useCallback(() => {
    let active = true;
    setLoading(true);
    void listCustomers(db, { search, sortBy: 'route' }).then((data) => {
      if (!active) return;
      setRows(data);
      setLoading(false);
    });
    return () => { active = false; };
  }, [db, search]));

  return (
    <Screen
      fab={
        <TouchableOpacity style={styles.fabButton} onPress={() => router.push('/customer/new')}>
          <Text style={styles.fabText}>＋</Text>
        </TouchableOpacity>
      }
    >
      <Field label="搜索姓名或电话" value={search} onChangeText={setSearch} placeholder="输入关键词即时筛选" />
      {loading ? <Loading /> : rows.length === 0 ? <EmptyState text="没有匹配的客户" /> : rows.map((c) => (
        <TouchableOpacity key={c.id} onPress={() => router.push(`/customer/${c.id}`)}>
          <Card>
            <Text style={styles.name}>{c.name}</Text>
            <Text style={styles.meta}>{c.phone || '未填电话'}　|　路线序号 {c.route_seq}</Text>
            {c.address ? <Text style={styles.meta}>{c.address}</Text> : null}
          </Card>
        </TouchableOpacity>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  fabButton: { width: 56, height: 56, borderRadius: 28, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  fabText: { color: '#FFFFFF', fontSize: 30, lineHeight: 32, fontWeight: '400' },
  name: { color: colors.text, fontSize: 16, fontWeight: '600' },
  meta: { color: colors.muted, fontSize: 13, marginTop: 4 },
});
