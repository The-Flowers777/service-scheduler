import React, { useCallback, useState } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { StyleSheet, Text, View } from 'react-native';
import { CollapsibleCard, Chip, Field, GhostButton, Loading, PrimaryButton, Row, Screen } from '../../../src/components/ui.tsx';
import { createServiceType, listServiceTypes, updateServiceType } from '../../../src/dao/serviceTypes.ts';
import type { ServiceType } from '../../../src/db/types.ts';
import { aiErrorText, isAiEndpointValid } from '../../../src/domain/ai.ts';
import { useAppTheme } from '../../../src/hooks/useAppTheme.ts';
import { pingAi } from '../../../src/services/aiClient.ts';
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
  const aiFillEnabled = useSettingsStore((st) => st.aiFillEnabled);
  const aiVoiceEnabled = useSettingsStore((st) => st.aiVoiceEnabled);
  const aiNoteEnabled = useSettingsStore((st) => st.aiNoteEnabled);
  const aiEndpoint = useSettingsStore((st) => st.aiEndpoint);
  const aiToken = useSettingsStore((st) => st.aiToken);
  const setAiFillEnabled = useSettingsStore((st) => st.setAiFillEnabled);
  const setAiVoiceEnabled = useSettingsStore((st) => st.setAiVoiceEnabled);
  const setAiNoteEnabled = useSettingsStore((st) => st.setAiNoteEnabled);
  const setAiEndpoint = useSettingsStore((st) => st.setAiEndpoint);
  const setAiToken = useSettingsStore((st) => st.setAiToken);
  const [pingState, setPingState] = useState<'idle' | 'busy' | 'ok' | 'err'>('idle');
  const [pingText, setPingText] = useState('');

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

  const testConnection = async () => {
    if (!isAiEndpointValid(aiEndpoint)) {
      setPingState('err');
      setPingText('服务地址无效，请填写 https:// 开头的代理地址');
      return;
    }
    setPingState('busy');
    setPingText('正在连接…');
    try {
      const result = await pingAi({ endpoint: aiEndpoint.trim(), token: aiToken.trim() });
      setPingState('ok');
      setPingText(`连接成功：文本整理${result.llm ? '可用' : '未配置'} · 语音识别${result.asr ? '可用' : '未配置'}`);
    } catch (error) {
      setPingState('err');
      setPingText(aiErrorText(error));
    }
  };

  const aiStatus = aiFillEnabled
    ? (isAiEndpointValid(aiEndpoint) ? `已启用 · 语音${aiVoiceEnabled ? '开' : '关'} · 备注整理${aiNoteEnabled ? '开' : '关'}` : '已开启但未填服务地址')
    : '未启用 · 仅本地规则填充';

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

      <CollapsibleCard title="云端 AI（可选）" subtitle={aiStatus}>
        <Text style={s.fieldLabel}>云端智能填充</Text>
        <Row>
          <Chip label="开启" selected={aiFillEnabled} onPress={() => setAiFillEnabled(true)} />
          <Chip label="关闭" selected={!aiFillEnabled} onPress={() => setAiFillEnabled(false)} />
        </Row>
        <Text style={s.aiHint}>开启后，记预约页可把当次一句话或短录音发到你的代理进行语音转文字与字段提取；关闭或连接失败时自动退回本机规则解析。</Text>

        <Text style={[s.fieldLabel, { marginTop: spacing.md }]}>语音转文字（≤60 秒）</Text>
        <Row>
          <Chip label="启用" selected={aiVoiceEnabled} onPress={() => setAiVoiceEnabled(true)} />
          <Chip label="不启用" selected={!aiVoiceEnabled} onPress={() => setAiVoiceEnabled(false)} />
        </Row>

        <Text style={[s.fieldLabel, { marginTop: spacing.md }]}>备注整理（可选）</Text>
        <Row>
          <Chip label="启用" selected={aiNoteEnabled} onPress={() => setAiNoteEnabled(true)} />
          <Chip label="不启用" selected={!aiNoteEnabled} onPress={() => setAiNoteEnabled(false)} />
        </Row>
        <Text style={s.aiHint}>只把口述整理成规范服务记录，不提供诊断、治疗方案或用药建议；涉及医疗处置仅提示遵医嘱。</Text>

        <Field compact label="代理服务地址" value={aiEndpoint} onChangeText={(v) => { setAiEndpoint(v); setPingState('idle'); setPingText(''); }} placeholder="https://xxx.workers.dev" keyboardType="url" autoCapitalize="none" />
        <Field compact label="访问口令" value={aiToken} onChangeText={(v) => { setAiToken(v); setPingState('idle'); setPingText(''); }} placeholder="与代理 AI_TOKEN 一致" secure autoCapitalize="none" />
        <Row>
          <GhostButton title={pingState === 'busy' ? '连接中…' : '测试连接'} onPress={() => { void testConnection(); }} />
        </Row>
        {pingText ? <Text style={[s.aiHint, { color: pingState === 'err' ? c.danger : c.success }]}>{pingText}</Text> : null}
        <Text style={s.aiNote}>厂商密钥只保存在你自建的代理（仓库 proxy/worker.js，可免费部署到 Cloudflare Workers）；App 与仓库均不内置 Key。仅上传当次口述的一句话或短录音，不上传客户档案、病史与金额。</Text>
      </CollapsibleCard>

      <CollapsibleCard title="数据" subtitle="导入 / 导出与备份">
        <GhostButton title="导入 / 导出与备份" onPress={() => router.push('/backup')} />
      </CollapsibleCard>

      <CollapsibleCard title="关于" subtitle="v1.3.0（芋含专版）· 那时花开">
        <Row>
          <Text style={s.aboutLabel}>开发者</Text>
          <Text style={s.aboutValue}>那时花开</Text>
        </Row>
        <Row>
          <Text style={s.aboutLabel}>版本</Text>
          <Text style={s.aboutValue}>v1.3.0（芋含专版）</Text>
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
    aiHint: { color: c.muted, fontSize: fs(12), marginTop: spacing.sm, lineHeight: 18 },
    aiNote: { color: c.muted, fontSize: fs(11), marginTop: spacing.sm, lineHeight: 16 },
    aboutLabel: { color: c.muted, fontSize: fs(14), marginBottom: spacing.sm },
    aboutValue: { color: c.text, fontSize: fs(14), flex: 1, textAlign: 'right', marginBottom: spacing.sm },
  });
}
