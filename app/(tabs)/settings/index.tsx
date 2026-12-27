import React, { useCallback, useState } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { StyleSheet, Text } from 'react-native';
import { CollapsibleCard, Chip, Field, GhostButton, Loading, PrimaryButton, Row, Screen } from '../../../src/components/ui.tsx';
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

  const modeLabel = THEME_MODE_OPTIONS.find((o) => o.key === themeMode)?.label ?? '跟随系统';
  const fontLabel = FONT_SIZE_OPTIONS.find((o) => o.key === fontSize)?.label ?? '标准';

  return (
    <Screen>
      {/* 全部卡片默认收起，点击标题行展开设置或详情 */}
      <CollapsibleCard title="外观" subtitle={`${modeLabel} · 字体${fontLabel}`}>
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
      </CollapsibleCard>

      {loading ? <Loading /> : types.map((t) => (
        <CollapsibleCard
          key={t.id}
          title={t.name}
          subtitle={`${formatCents(t.default_price_cents)} / 次 · ${t.active ? '启用中' : '已停用'}`}
        >
          <Row>
            <GhostButton title="编辑" onPress={() => startEdit(t)} />
            <GhostButton title={t.active ? '停用' : '启用'} onPress={() => { void updateServiceType(db, t.id, { active: t.active ? 0 : 1 }).then(reload); }} />
          </Row>
        </CollapsibleCard>
      ))}

      <CollapsibleCard
        title={editingId ? '编辑服务类型' : '新增服务类型'}
        subtitle={editingId ? '修改名称或默认价格' : '可自行维护服务项目与默认价'}
      >
        <Field compact label="名称" value={name} onChangeText={setName} placeholder="如：输液" />
        <Field compact label="默认价格（元）" value={price} onChangeText={setPrice} keyboardType="numeric" placeholder="15" />
        <Row>
          <PrimaryButton title={editingId ? '更新' : '保存'} onPress={() => { void saveType(); }} disabled={!name.trim()} />
          {editingId ? <GhostButton title="取消编辑" onPress={resetForm} /> : null}
        </Row>
      </CollapsibleCard>

      <CollapsibleCard title="数据" subtitle="导入 / 导出与备份">
        <GhostButton title="导入 / 导出与备份" onPress={() => router.push('/backup')} />
      </CollapsibleCard>

      <CollapsibleCard title="关于" subtitle="v1.2.0（芋含专版）· 那时花开">
        <Row>
          <Text style={s.aboutLabel}>开发者</Text>
          <Text style={s.aboutValue}>那时花开</Text>
        </Row>
        <Row>
          <Text style={s.aboutLabel}>版本</Text>
          <Text style={s.aboutValue}>v1.2.0（芋含专版）</Text>
        </Row>
        <Row>
          <Text style={s.aboutLabel}>日期</Text>
          <Text style={s.aboutValue}>2026.12</Text>
        </Row>
      </CollapsibleCard>
    </Screen>
  );
}

function makeStyles(c: ReturnType<typeof useAppTheme>['c'], fs: (n: number) => number, spacing: { xs: number; sm: number; md: number; lg: number; xl: number }) {
  return StyleSheet.create({
    fieldLabel: { color: c.muted, fontSize: fs(13), marginBottom: spacing.sm },
    hint: { color: c.muted, fontSize: fs(12), marginTop: spacing.md, lineHeight: 18 },
    aboutLabel: { color: c.muted, fontSize: fs(14), marginBottom: spacing.sm },
    aboutValue: { color: c.text, fontSize: fs(14), flex: 1, textAlign: 'right', marginBottom: spacing.sm },
  });
}
