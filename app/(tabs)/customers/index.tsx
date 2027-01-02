import React, { useCallback, useMemo, useState } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Card, EmptyState, Fab, Field, Loading, Screen, callPhone } from '../../../src/components/ui.tsx';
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
    void listCustomers(db, { search }).then((data) => {
      if (!active) return;
      setRows(data);
      setLoading(false);
    });
    return () => { active = false; };
  }, [db, search]));

  return (
    <Screen fab={<Fab label="新增客户" icon="person-add-outline" onPress={() => router.push('/customer/new')} />}>
      <Field label="搜索姓名或电话" value={search} onChangeText={setSearch} placeholder="输入关键词即时筛选" />
      {loading ? <Loading /> : rows.length === 0 ? <EmptyState text="没有匹配的客户" /> : rows.map((cust) => (
        <Card key={cust.id} style={s.card}>
          <View style={s.row}>
            <TouchableOpacity style={s.info} onPress={() => router.push(`/customer/${cust.id}`)} accessibilityRole="button">
              <Text style={s.name}>{cust.name}</Text>
              <Text style={s.meta}>{cust.phone || '未填电话'}</Text>
              {cust.address ? <Text style={s.meta}>{cust.address}</Text> : null}
            </TouchableOpacity>
            {cust.phone ? (
              <TouchableOpacity
                style={s.callBtn}
                onPress={() => { void callPhone(cust.phone ?? ''); }}
                accessibilityRole="button"
                accessibilityLabel={`拨打 ${cust.name}`}
              >
                <Ionicons name="call-outline" size={fs(20)} color={c.primary} />
              </TouchableOpacity>
            ) : null}
          </View>
        </Card>
      ))}
      <Text style={s.tip}>点姓名查看档案，点右侧电话图标可直接拨打</Text>
    </Screen>
  );
}

function makeStyles(c: ReturnType<typeof useAppTheme>['c'], fs: (n: number) => number) {
  return StyleSheet.create({
    card: { paddingVertical: 14, paddingHorizontal: 16 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    info: { flex: 1 },
    callBtn: {
      width: 40, height: 40, borderRadius: 20,
      backgroundColor: c.primarySoft, alignItems: 'center', justifyContent: 'center',
    },
    name: { color: c.text, fontSize: fs(16), fontWeight: '600' },
    meta: { color: c.muted, fontSize: fs(13), marginTop: 4 },
    tip: { color: c.muted, fontSize: fs(11), textAlign: 'center', marginTop: 8 },
  });
}
