import React, { useCallback, useState } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { StyleSheet, Text, TouchableOpacity } from 'react-native';
import { Card, Field, GhostButton, Loading, PrimaryButton, Row, Screen, SectionTitle } from '../../../src/components/ui.tsx';
import { createServiceType, listServiceTypes, updateServiceType } from '../../../src/dao/serviceTypes.ts';
import type { ServiceType } from '../../../src/db/types.ts';
import { colors, spacing } from '../../../src/theme.ts';
import { formatCents } from '../../../src/utils/money.ts';
import { yuanToCents } from '../../../src/utils/money.ts';

export default function SettingsScreen() {
  const db = useSQLiteContext();
  const [types, setTypes] = useState<ServiceType[]>([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');

  const reload = useCallback(() => {
    setLoading(true);
    void listServiceTypes(db, true).then((data) => { setTypes(data); setLoading(false); });
  }, [db]);

  useFocusEffect(useCallback(() => { reload(); return () => undefined; }, [reload]));

  const add = async () => {
    if (!name.trim() || !price.trim()) return;
    await createServiceType(db, { name: name.trim(), default_price_cents: yuanToCents(Number(price) || 0) });
    setName('');
    setPrice('');
    reload();
  };

  return (
    <Screen title="设置">
      <SectionTitle>服务类型与价格（自行维护）</SectionTitle>
      {loading ? <Loading /> : types.map((t) => (
        <Card key={t.id}>
          <Row>
            <Text style={styles.name}>{t.name}</Text>
            <Text style={styles.price}>{formatCents(t.default_price_cents)} / 次</Text>
          </Row>
          <Row>
            <GhostButton title={t.active ? '停用' : '启用'} onPress={() => { void updateServiceType(db, t.id, { active: t.active ? 0 : 1 }).then(reload); }} />
          </Row>
        </Card>
      ))}
      <Card>
        <Text style={styles.sub}>新增服务类型</Text>
        <Field label="名称" value={name} onChangeText={setName} placeholder="如：康复训练" />
        <Field label="默认价格（元）" value={price} onChangeText={setPrice} keyboardType="numeric" placeholder="如：120" />
        <PrimaryButton title="保存" onPress={() => { void add(); }} disabled={!name.trim() || !price.trim()} />
      </Card>
      <SectionTitle>数据</SectionTitle>
      <Card>
        <GhostButton title="导入 / 导出与备份" onPress={() => router.push('/backup/index')} />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  name: { color: colors.text, fontSize: 16, fontWeight: '600', flex: 1 },
  price: { color: colors.primary, fontSize: 15, fontWeight: '600' },
  sub: { color: colors.text, fontSize: 15, fontWeight: '600', marginBottom: spacing.md },
});
