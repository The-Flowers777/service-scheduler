import React, { useCallback, useMemo, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { Badge, Card, EmptyState, GhostButton, Loading, Screen, SectionTitle } from '../../src/components/ui.tsx';
import { emptyTrash, listTrashItems, purgeExpiredTrash, restoreAppointment, type TrashItem } from '../../src/dao/trash.ts';
import { TRASH_RETENTION_DAYS, trashRemainingDays } from '../../src/domain/trash.ts';
import { useAppTheme } from '../../src/hooks/useAppTheme.ts';
import { formatDate } from '../../src/utils/date.ts';

export default function TrashScreen() {
  const db = useSQLiteContext();
  const { c, fs, spacing } = useAppTheme();
  const s = useMemo(() => makeStyles(c, fs, spacing), [c, fs, spacing]);
  const [rows, setRows] = useState<TrashItem[]>([]);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(() => {
    let active = true;
    setLoading(true);
    void purgeExpiredTrash(db).then(() => listTrashItems(db)).then((data) => {
      if (!active) return;
      setRows(data);
      setLoading(false);
    }).catch(() => {
      if (!active) return;
      setLoading(false);
    });
    return () => { active = false; };
  }, [db]);

  useFocusEffect(reload);

  const doRestore = (item: TrashItem) => {
    void restoreAppointment(db, item.id).then(() => {
      Alert.alert('已恢复', `${item.customer_name} 的预约已回到排期与统计中`);
      reload();
    }).catch((e: unknown) => Alert.alert('无法恢复', e instanceof Error ? e.message : '请稍后再试'));
  };

  const doPurge = (item: TrashItem) => {
    Alert.alert('彻底删除？', `${item.customer_name} · ${formatDate(item.start_at)} 删除后无法恢复。`, [
      { text: '取消', style: 'cancel' },
      { text: '彻底删除', style: 'destructive', onPress: () => {
        void emptyTrash(db, item.id).then(reload);
      } },
    ]);
  };

  const clearAll = () => {
    Alert.alert('清空回收站？', '所有已删除预约将被彻底清除，无法恢复。', [
      { text: '取消', style: 'cancel' },
      { text: '清空', style: 'destructive', onPress: () => {
        void emptyTrash(db).then(reload);
      } },
    ]);
  };

  return (
    <Screen back>
      <Text style={s.hint}>删除的预约会在这里保留 {TRASH_RETENTION_DAYS} 天，期间可一键恢复；超期后进入本页自动清理。已收款预约不会被删除。</Text>
      <SectionTitle icon="trash-outline">可恢复的预约（{rows.length}）</SectionTitle>
      {loading ? <Loading /> : rows.length === 0 ? <EmptyState text="回收站为空" icon="trash-outline" /> : (
        rows.map((item) => (
          <Card key={item.id}>
            <View style={s.row}>
              <Text style={s.name}>{item.customer_name} · {item.service_type_name}</Text>
              <Badge label={`剩 ${trashRemainingDays(item.deleted_at)} 天`} tone="warning" />
            </View>
            <Text style={s.meta}>首次上门：{formatDate(item.start_at)} · 共 {item.plan_count} 次</Text>
            <Text style={s.meta}>删除于：{new Date(item.deleted_at).toLocaleString('zh-CN')}</Text>
            <View style={s.actions}>
              <GhostButton title="恢复预约" icon="refresh-outline" onPress={() => doRestore(item)} />
              <GhostButton title="彻底删除" danger icon="trash-outline" onPress={() => doPurge(item)} />
            </View>
          </Card>
        ))
      )}
      {rows.length > 0 ? <GhostButton title="清空回收站" danger icon="trash-outline" onPress={clearAll} /> : null}
    </Screen>
  );
}

function makeStyles(
  c: ReturnType<typeof useAppTheme>['c'],
  fs: (n: number) => number,
  spacing: { xs: number; sm: number; md: number; lg: number; xl: number },
) {
  return StyleSheet.create({
    hint: { color: c.muted, fontSize: fs(12), lineHeight: 18, marginBottom: spacing.sm },
    row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
    name: { color: c.text, fontSize: fs(15), fontWeight: '600', flex: 1 },
    meta: { color: c.muted, fontSize: fs(12), marginTop: 4 },
    actions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm },
  });
}
