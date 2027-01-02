import React, { useCallback, useState } from 'react';
import Constants from 'expo-constants';
import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, Text, View } from 'react-native';
import { Chip, CollapsibleCard, Field, GhostButton, GroupTitle, Loading, PrimaryButton, Row, Screen } from '../../../src/components/ui.tsx';
import { createServiceType, listServiceTypes, updateServiceType } from '../../../src/dao/serviceTypes.ts';
import type { ServiceType } from '../../../src/db/types.ts';
import { aiErrorText, isAiEndpointValid } from '../../../src/domain/ai.ts';
import { useAppTheme } from '../../../src/hooks/useAppTheme.ts';
import { pingAi } from '../../../src/services/aiClient.ts';
import {
  getScheduledReminderCount,
  hasReminderPermission,
  requestReminderPermission,
  syncAppointmentReminders,
} from '../../../src/services/notifications.ts';
import { useSettingsStore } from '../../../src/store/settings.ts';
import { FONT_SIZE_OPTIONS, THEME_MODE_OPTIONS } from '../../../src/theme.ts';
import { formatCents, yuanToCents } from '../../../src/utils/money.ts';

/** 版本随 app.json 自动变化，避免设置页版本号与实际 APK 漂移。 */
const APP_VERSION = `v${Constants.expoConfig?.version ?? '1.6.0'}`;

export default function SettingsScreen() {
  const db = useSQLiteContext();
  const { c, fs, spacing, radius } = useAppTheme();
  const s = makeStyles(c, fs, spacing, radius);
  const themeMode = useSettingsStore((st) => st.themeMode);
  const fontSize = useSettingsStore((st) => st.fontSize);
  const conflictMode = useSettingsStore((st) => st.conflictMode);
  const remindersEnabled = useSettingsStore((st) => st.remindersEnabled);
  const setThemeMode = useSettingsStore((st) => st.setThemeMode);
  const setFontSize = useSettingsStore((st) => st.setFontSize);
  const setConflictMode = useSettingsStore((st) => st.setConflictMode);
  const setRemindersEnabled = useSettingsStore((st) => st.setRemindersEnabled);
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
  const [reminderPerm, setReminderPerm] = useState(false);
  const [reminderCount, setReminderCount] = useState(0);

  const [types, setTypes] = useState<ServiceType[]>([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState('');
  const [price, setPrice] = useState('15');
  const [editingId, setEditingId] = useState<string | null>(null);

  const reload = useCallback(() => {
    setLoading(true);
    void listServiceTypes(db, true).then((data) => { setTypes(data); setLoading(false); });
  }, [db]);

  useFocusEffect(useCallback(() => {
    reload();
    void Promise.all([hasReminderPermission(), getScheduledReminderCount()]).then(([perm, count]) => {
      setReminderPerm(perm);
      setReminderCount(count);
    });
    return () => undefined;
  }, [reload]));

  const toggleReminders = async (on: boolean) => {
    setRemindersEnabled(on);
    if (on) {
      const granted = await requestReminderPermission();
      setReminderPerm(granted);
    }
    await syncAppointmentReminders(db, on, { requestPermission: false });
    setReminderCount(await getScheduledReminderCount());
  };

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
      const missing = [
        !result.llm ? '文本整理缺 LLM_API_KEY' : null,
        !result.asr ? '语音识别缺 BAIDU_API_KEY（或 BAIDU_AK/SK）' : null,
      ].filter(Boolean).join('；');
      setPingText(`连接成功：文本整理${result.llm ? '可用' : '未配置'} · 语音识别${result.asr ? '可用' : '未配置'}${missing ? `。${missing}，补填后请重新部署函数` : ''}`);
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
      <LinearGradient colors={[c.heroFrom, c.heroTo]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.brand}>
        <View style={s.brandIcon}>
          <Ionicons name="medkit-outline" size={26} color="#FFFFFF" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={s.brandTitle}>上门预约</Text>
          <Text style={s.brandSub}>客户 · 排期 · 收费</Text>
        </View>
        <View style={s.versionPill}>
          <Text style={s.versionText}>{APP_VERSION}</Text>
        </View>
      </LinearGradient>

      <GroupTitle icon="color-palette-outline" title="外观" />
      <CollapsibleCard icon="color-palette-outline" title="主题与字体" subtitle={`${modeLabel} · 字体${fontLabel}`}>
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

      <GroupTitle icon="medkit-outline" title="服务类型" />
      {loading ? <Loading /> : (
        <CollapsibleCard
          icon="medkit-outline"
          title="输液 · 换药 · 自定义"
          subtitle={`共 ${types.length} 项 · 默认价可自行维护`}
        >
          {types.map((t) => (
            <View key={t.id} style={s.typeRow}>
              <View style={{ flex: 1 }}>
                <Text style={s.typeName}>{t.name}</Text>
                <Text style={s.typeMeta}>{formatCents(t.default_price_cents)} / 次 · {t.active ? '启用中' : '已停用'}</Text>
              </View>
              <GhostButton title="编辑" icon="create-outline" onPress={() => startEdit(t)} />
              <GhostButton title={t.active ? '停用' : '启用'} onPress={() => { void updateServiceType(db, t.id, { active: t.active ? 0 : 1 }).then(reload); }} />
            </View>
          ))}
          <View style={s.divider} />
          <Text style={s.fieldLabel}>{editingId ? '编辑服务类型' : '新增服务类型'}</Text>
          <Row>
            <View style={s.half}>
              <Field compact label="名称" value={name} onChangeText={setName} placeholder="如：输液" />
            </View>
            <View style={s.half}>
              <Field compact label="默认价格（元）" value={price} onChangeText={setPrice} keyboardType="numeric" placeholder="15" />
            </View>
          </Row>
          <Row>
            <PrimaryButton title={editingId ? '更新' : '保存服务'} onPress={() => { void saveType(); }} disabled={!name.trim()} />
            {editingId ? <GhostButton title="取消编辑" onPress={resetForm} /> : null}
          </Row>
        </CollapsibleCard>
      )}

      <GroupTitle icon="sparkles-outline" title="云端 AI" />
      <CollapsibleCard icon="sparkles-outline" title="语音与智能填充（可选）" subtitle={aiStatus}>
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

        <Field compact label="代理服务地址" value={aiEndpoint} onChangeText={(v) => { setAiEndpoint(v); setPingState('idle'); setPingText(''); }} placeholder="https://xxxx.<地域>.app.tencentyun.com" keyboardType="url" autoCapitalize="none" />
        <Field compact label="访问口令" value={aiToken} onChangeText={(v) => { setAiToken(v); setPingState('idle'); setPingText(''); }} placeholder="与代理 AI_TOKEN 一致" secure autoCapitalize="none" />
        <Row>
          <GhostButton title={pingState === 'busy' ? '连接中…' : '测试连接'} icon="flash-outline" onPress={() => { void testConnection(); }} />
        </Row>
        {pingText ? <Text style={[s.aiHint, { color: pingState === 'err' ? c.danger : c.success }]}>{pingText}</Text> : null}
        <Text style={s.aiNote}>厂商密钥只保存在你自建的代理（仓库 proxy/worker.js，部署为腾讯云 SCF Web 函数并开启「函数 URL」）；App 与仓库均不内置 Key。仅上传当次口述的一句话或短录音，不上传客户档案、病史与金额。</Text>
      </CollapsibleCard>

      <GroupTitle icon="alert-circle-outline" title="预约防冲突" />
      <CollapsibleCard
        icon="alert-circle-outline"
        title="时段冲突校验"
        subtitle={conflictMode === 'block' ? '严格拦截 · 前后 30 分钟' : '仅提醒 · 可确认后保存'}
      >
        <Text style={s.hint}>新建或修改预约时，若同一时段前后 30 分钟内已有上门，会列出冲突客户与时间，避免撞单。</Text>
        <Row>
          <Chip label="严格拦截" selected={conflictMode === 'block'} onPress={() => setConflictMode('block')} />
          <Chip label="仅提醒" selected={conflictMode === 'warn'} onPress={() => setConflictMode('warn')} />
        </Row>
        <Text style={s.aiNote}>历史已完成或跳过的上门时间不会改动，也不参与冲突判定；已取消预约不视为撞单。</Text>
      </CollapsibleCard>

      <GroupTitle icon="notifications-outline" title="上门提醒" />
      <CollapsibleCard
        icon="notifications-outline"
        title="本地定时提醒"
        subtitle={!remindersEnabled
          ? '已关闭'
          : reminderPerm ? `已授权 · 已排定 ${reminderCount} 条提醒` : '待授予系统通知权限'}
      >
        <Text style={s.hint}>无需联网或云推送：按手机本地排期，在上门当天 08:00 与上门前 1 小时各提醒一次；已完成、已跳过与已取消上门不提醒。</Text>
        <Row>
          <Chip label="开启提醒" selected={remindersEnabled} onPress={() => { void toggleReminders(true); }} />
          <Chip label="关闭提醒" selected={!remindersEnabled} onPress={() => { void toggleReminders(false); }} />
        </Row>
        {remindersEnabled && !reminderPerm ? <Text style={s.aiNote}>当前未获得通知权限，点「开启提醒」授权后即可生效；也可在系统设置中允许通知。</Text> : null}
        <Row style={{ marginTop: spacing.sm }}>
          <GhostButton
            title="立即同步提醒"
            icon="refresh-outline"
            onPress={() => { void syncAppointmentReminders(db, remindersEnabled, { requestPermission: true }).then(async () => {
              setReminderPerm(await hasReminderPermission());
              setReminderCount(await getScheduledReminderCount());
            }); }}
          />
        </Row>
        <Text style={s.aiNote}>采用系统约时投递（非精确闹钟），可能有数分钟误差；不会申请精确闹钟权限。</Text>
      </CollapsibleCard>

      <GroupTitle icon="archive-outline" title="数据备份导出" />
      <CollapsibleCard icon="archive-outline" title="导入 / 导出与备份" subtitle="备份文件可随时恢复到本机">
        <GhostButton title="进入导入导出" icon="folder-open-outline" onPress={() => router.push('/backup')} />
        <View style={{ height: 8 }} />
        <GhostButton title="回收站（7 天内可恢复）" icon="trash-outline" onPress={() => router.push('/trash')} />
        <Text style={s.aiNote}>删除的预约保留 7 天，可进入回收站一键恢复或彻底清除。</Text>
      </CollapsibleCard>

      <GroupTitle icon="information-circle-outline" title="关于 App" />
      <CollapsibleCard icon="information-circle-outline" title="上门预约" subtitle={`${APP_VERSION}（芋含专版）· 那时花开`}>
        <Row>
          <Text style={s.aboutLabel}>开发者</Text>
          <Text style={s.aboutValue}>那时花开</Text>
        </Row>
        <Row>
          <Text style={s.aboutLabel}>版本</Text>
          <Text style={s.aboutValue}>{APP_VERSION}（芋含专版）</Text>
        </Row>
        <Row>
          <Text style={s.aboutLabel}>日期</Text>
          <Text style={s.aboutValue}>2026.12</Text>
        </Row>
      </CollapsibleCard>
    </Screen>
  );
}

function makeStyles(
  c: ReturnType<typeof useAppTheme>['c'],
  fs: (n: number) => number,
  spacing: { xs: number; sm: number; md: number; lg: number; xl: number },
  radius: { sm: number; md: number; lg: number },
) {
  return StyleSheet.create({
    brand: { borderRadius: radius.lg, padding: spacing.lg, marginBottom: spacing.sm, flexDirection: 'row', alignItems: 'center', gap: spacing.md },
    brandIcon: { width: 46, height: 46, borderRadius: 14, backgroundColor: '#FFFFFF22', alignItems: 'center', justifyContent: 'center' },
    brandTitle: { color: '#FFFFFF', fontSize: fs(20), fontWeight: '700' },
    brandSub: { color: '#D9E9F2', fontSize: fs(11), marginTop: 2 },
    versionPill: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: radius.lg, backgroundColor: '#FFFFFF22' },
    versionText: { color: '#FFFFFF', fontSize: fs(11), fontWeight: '600' },
    fieldLabel: { color: c.muted, fontSize: fs(13), marginBottom: spacing.sm },
    hint: { color: c.muted, fontSize: fs(12), marginTop: spacing.md, lineHeight: 18 },
    aiHint: { color: c.muted, fontSize: fs(12), marginTop: spacing.sm, lineHeight: 18 },
    aiNote: { color: c.muted, fontSize: fs(11), marginTop: spacing.sm, lineHeight: 16 },
    aboutLabel: { color: c.muted, fontSize: fs(14), marginBottom: spacing.sm },
    aboutValue: { color: c.text, fontSize: fs(14), flex: 1, textAlign: 'right', marginBottom: spacing.sm },
    typeRow: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 8 },
    typeName: { color: c.text, fontSize: fs(15), fontWeight: '600' },
    typeMeta: { color: c.muted, fontSize: fs(12), marginTop: 2 },
    divider: { height: 1, backgroundColor: c.border, marginVertical: spacing.sm },
    half: { flex: 1 },
  });
}
