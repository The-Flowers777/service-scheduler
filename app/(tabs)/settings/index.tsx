import React, { useCallback, useState } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Card, Chip, Field, GhostButton, Loading, PrimaryButton, Row, Screen, SectionTitle } from '../../../src/components/ui.tsx';
import { createServiceType, listServiceTypes, updateServiceType } from '../../../src/dao/serviceTypes.ts';
import type { ServiceType } from '../../../src/db/types.ts';
import { useAppTheme } from '../../../src/hooks/useAppTheme.ts';
import { useSettingsStore } from '../../../src/store/settings.ts';
import { FONT_SIZE_OPTIONS, THEME_MODE_OPTIONS } from '../../../src/theme.ts';
import { formatCents, yuanToCents } from '../../../src/utils/money.ts';

export default function SettingsScreen() {
  const db = useSQLiteContext();
  const { c, fs, spacing } = useAppTheme();
  const s = makeStyles(c, fs, spacing);
  const themeMode = useSettingsStore((st) => st.themeMode);
  const fontSize = useSettingsStore((st) => st.fontSize);
  const setThemeMode = useSettingsStore((st) => st.setThemeMode);
  const setFontSize = useSettingsStore((st) => st.setFontSize);

  const [types, setTypes] = useState<ServiceType[]>([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState('');
  const [price, setPrice] = useState('15');
  const [editingId, setEditingId] = useState<string | null>(null);

  const reload = useCallback(() => {
    setLoading(true);
    void listServiceTypes(db, true).then((data) => { setTypes(data); setLoading(false); });
  }, [db]);

  useFocusEffect(useCallback(() => { reload(); return () => undefined; }, [reload]));

  const resetForm = () => { setName(''); setPrice('15'); setEditingId(null); };

  const saveType = async () => {
    if (!name.trim()) return;
    const cents = yuanToCents(Number(price) || 0);
    if (editingId) {
      await updateServiceType(db, editingId, { name: name.trim(), default_price_cents: cents });
    } else {
      await createServiceType(db, { name: name.trim(), default_price_cents: cents });
    }
    resetForm();
    reload();
  };

  const startEdit = (t: ServiceType) => {
    setEditingId(t.id);
    setName(t.name);
    setPrice((t.default_price_cents / 100).toFixed(2));
  };

  return (
    <Screen>
      <SectionTitle>外观</SectionTitle>
      <Card>
        <Text style={s.fieldLabel}>主题模式</Text>
        <Row>
          {THEME_MODE_OPTIONS.map((opt) => (
            <Chip key={opt.key} label={opt.label} selected={themeMode === opt.key} onPress={() => setThemeMode(opt.key)} />
          ))}
        </Row>
        <Text style={[s.fieldLabel, { marginTop: spacing.md }]}>字体大小</Text>
        <Row>
          {FONT_SIZE_OPTIONS.map((opt) => (
            <Chip key={opt.key} label={opt.label} selected={fontSize === opt.key} onPress={() => setFontSize(opt.key)} />
          ))}
        </Row>
        <Text style={s.hint}>设置即时生效，文字与配色在全 App 保持一致。</Text>
      </Card>

      <SectionTitle>服务类型与价格（自行维护）</SectionTitle>
      {loading ? <Loading /> : types.map((t) => (
        <Card key={t.id}>
          <Row>
            <Text style={s.name}>{t.name}</Text>
            <Text style={s.price}>{formatCents(t.default_price_cents)} / 次</Text>
          </Row>
          <Row>
            <GhostButton title="编辑" onPress={() => startEdit(t)} />
            <GhostButton title={t.active ? '停用' : '启用'} onPress={() => { void updateServiceType(db, t.id, { active: t.active ? 0 : 1 }).then(reload); }} />
          </Row>
        </Card>
      ))}
      <Card>
        <Text style={s.sub}>{editingId ? '编辑服务类型' : '新增服务类型'}</Text>
        <Field label="名称" value={name} onChangeText={setName} placeholder="如：输液" />
        <Field label="默认价格（元）" value={price} onChangeText={setPrice} keyboardType="numeric" placeholder="15" />
        <Row>
          <PrimaryButton title={editingId ? '更新' : '保存'} onPress={() => { void saveType(); }} disabled={!name.trim()} />
          {editingId ? <GhostButton title="取消编辑" onPress={resetForm} /> : null}
        </Row>
      </Card>

      <SectionTitle>数据</SectionTitle>
      <Card>
        <GhostButton title="导入 / 导出与备份" onPress={() => router.push('/backup')} />
      </Card>

      <SectionTitle>关于</SectionTitle>
      <Card>
        <Row>
          <Text style={s.aboutLabel}>开发者</Text>
          <Text style={s.aboutValue}>那时花开</Text>
        </Row>
        <Row>
          <Text style={s.aboutLabel}>版本</Text>
          <Text style={s.aboutValue}>v1.0.0.0（芋含专版）</Text>
        </Row>
        <Row>
          <Text style={s.aboutLabel}>日期</Text>
          <Text style={s.aboutValue}>2026.12</Text>
        </Row>
      </Card>
    </Screen>
  );
}

function makeStyles(c: ReturnType<typeof useAppTheme>['c'], fs: (n: number) => number, spacing: { xs: number; sm: number; md: number; lg: number; xl: number }) {
  return StyleSheet.create({
    name: { color: c.text, fontSize: fs(16), fontWeight: '600', flex: 1 },
    price: { color: c.primary, fontSize: fs(15), fontWeight: '600' },
    sub: { color: c.text, fontSize: fs(15), fontWeight: '600', marginBottom: spacing.md },
    fieldLabel: { color: c.muted, fontSize: fs(13), marginBottom: spacing.sm },
    hint: { color: c.muted, fontSize: fs(12), marginTop: spacing.md, lineHeight: 18 },
    aboutLabel: { color: c.muted, fontSize: fs(14), marginBottom: spacing.sm },
    aboutValue: { color: c.text, fontSize: fs(14), flex: 1, textAlign: 'right', marginBottom: spacing.sm },
  });
}
