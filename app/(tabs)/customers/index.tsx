import React, { useCallback, useMemo, useState } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { StyleSheet, Text, TouchableOpacity } from 'react-native';
import { Card, EmptyState, Field, Loading, Screen } from '../../../src/components/ui.tsx';
import { listCustomers } from '../../../src/dao/customers.ts';
import type { Customer } from '../../../src/db/types.ts';
import { useAppTheme } from '../../../src/hooks/useAppTheme.ts';

export default function CustomersScreen() {
  const db = useSQLiteContext();
  const { c, fs, spacing } = useAppTheme();
  const s = useMemo(() => makeStyles(c, fs), [c, fs]);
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
        <TouchableOpacity style={s.fabButton} onPress={() => router.push('/customer/new')}>
          <Text style={s.fabText}>＋</Text>
        </TouchableOpacity>
      }
    >
      <Field label="搜索姓名或电话" value={search} onChangeText={setSearch} placeholder="输入关键词即时筛选" />
      {loading ? <Loading /> : rows.length === 0 ? <EmptyState text="没有匹配的客户" /> : rows.map((cust) => (
        <TouchableOpacity key={cust.id} onPress={() => router.push(`/customer/${cust.id}`)}>
          <Card>
            <Text style={s.name}>{cust.name}</Text>
            <Text style={s.meta}>{cust.phone || '未填电话'}　|　路线序号 {cust.route_seq}</Text>
            {cust.address ? <Text style={s.meta}>{cust.address}</Text> : null}
          </Card>
        </TouchableOpacity>
      ))}
    </Screen>
  );
}

function makeStyles(c: ReturnType<typeof useAppTheme>['c'], fs: (n: number) => number) {
  return StyleSheet.create({
    fabButton: { width: 56, height: 56, borderRadius: 28, backgroundColor: c.primary, alignItems: 'center', justifyContent: 'center' },
    fabText: { color: c.onPrimary, fontSize: fs(30), lineHeight: 32, fontWeight: '400' },
    name: { color: c.text, fontSize: fs(16), fontWeight: '600' },
    meta: { color: c.muted, fontSize: fs(13), marginTop: 4 },
  });
}
