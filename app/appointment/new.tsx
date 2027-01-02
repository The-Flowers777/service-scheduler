import React, { useEffect, useMemo, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import Slider from '@react-native-community/slider';
import { Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Card, Chip, Field, GhostButton, PrimaryButton, Row, Screen } from '../../src/components/ui.tsx';
import { checkAppointmentConflicts, createAppointment } from '../../src/dao/appointments.ts';
import { createCustomer, findCustomerByPhone, getCustomer } from '../../src/dao/customers.ts';
import { listServiceTypes } from '../../src/dao/serviceTypes.ts';
import type { AppointmentMode, ServiceType } from '../../src/db/types.ts';
import { formatVisitConflicts } from '../../src/domain/conflict.ts';
import { parseQuickText, type ParsedAppointment } from '../../src/domain/parser.ts';
import { generateVisitTimes } from '../../src/domain/schedule.ts';
import { aiConfigReady, aiErrorText, noteRejectText } from '../../src/domain/ai.ts';
import { DATE_CHIPS, TIME_CHIPS, PLAN_MIN, PLAN_MAX, PLAN_DEFAULT } from '../../src/domain/options.ts';
import { useAppTheme } from '../../src/hooks/useAppTheme.ts';
import { useVoiceRecorder } from '../../src/hooks/useVoiceRecorder.ts';
import { aiFill, aiNote, transcribeAudio } from '../../src/services/aiClient.ts';
import { useSettingsStore } from '../../src/store/settings.ts';
import { DAY_MS, dateOffsetFromKey, formatDate, startOfDay, timeAt } from '../../src/utils/date.ts';

function fmtTime(hour: number, minute: number): string {
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

export default function NewAppointmentScreen() {
  const db = useSQLiteContext();
  const { c, fs, spacing } = useAppTheme();
  const s = useMemo(() => makeStyles(c, fs, spacing), [c, fs, spacing]);
  const params = useLocalSearchParams<{ date?: string; customerId?: string }>();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [dateOffset, setDateOffset] = useState(() => dateOffsetFromKey(String(params.date ?? '')) ?? 0);
  const [hour, setHour] = useState(6);
  const [minute, setMinute] = useState(0);
  const [address, setAddress] = useState('');
  const [note, setNote] = useState('');
  const [mode, setMode] = useState<AppointmentMode>('single');
  const [planCount, setPlanCount] = useState(PLAN_DEFAULT);
  const [types, setTypes] = useState<ServiceType[]>([]);
  const [serviceTypeId, setServiceTypeId] = useState<string | null>(null);
  const [matchedCustomerId, setMatchedCustomerId] = useState<string | null>(null);
  const [quickOpen, setQuickOpen] = useState(false);
  const [quickText, setQuickText] = useState('');
  const [busy, setBusy] = useState<'' | 'asr' | 'fill' | 'note'>('');
  const [aiHint, setAiHint] = useState('');

  const conflictMode = useSettingsStore((st) => st.conflictMode);
  const aiFillEnabled = useSettingsStore((st) => st.aiFillEnabled);
  const aiVoiceEnabled = useSettingsStore((st) => st.aiVoiceEnabled);
  const aiNoteEnabled = useSettingsStore((st) => st.aiNoteEnabled);
  const aiEndpoint = useSettingsStore((st) => st.aiEndpoint);
  const aiToken = useSettingsStore((st) => st.aiToken);
  const aiReady = aiConfigReady({ aiFillEnabled, aiEndpoint });
  const voiceReady = aiReady && aiVoiceEnabled;
  const noteReady = aiReady && aiNoteEnabled;
  const aiCallConfig = { endpoint: aiEndpoint.trim(), token: aiToken.trim() };

  const startAt = useMemo(() => timeAt(Date.now() + dateOffset * DAY_MS, hour, minute), [dateOffset, hour, minute]);

  useEffect(() => { void listServiceTypes(db).then((data) => setTypes(data)); }, [db]);
  useEffect(() => {
    if (types.length > 0 && !serviceTypeId) setServiceTypeId(types[0].id);
  }, [types, serviceTypeId]);
  useEffect(() => {
    const cid = String(params.customerId ?? '');
    if (!cid) return;
    void getCustomer(db, cid).then((cust) => {
      if (!cust) return;
      setMatchedCustomerId(cust.id);
      setName(cust.name);
      setPhone(cust.phone ?? '');
      setAddress(cust.address ?? '');
    });
  }, [db, params.customerId]);
  useEffect(() => {
    if (phone.replace(/\D/g, '').length < 7) return;
    void findCustomerByPhone(db, phone.trim()).then((customer) => {
      if (!customer) { setMatchedCustomerId(null); return; }
      setMatchedCustomerId(customer.id);
      setName(customer.name);
      setAddress(customer.address ?? '');
    });
  }, [db, phone]);

  const openDatePicker = () => {
    DateTimePickerAndroid.open({
      mode: 'date',
      value: new Date(timeAt(Date.now() + dateOffset * DAY_MS, hour, minute)),
      onChange: (event, date) => {
        if (event.type === 'set' && date) {
          setDateOffset(Math.round((startOfDay(date.getTime()) - startOfDay(Date.now())) / DAY_MS));
        }
      },
    });
  };

  const openTimePicker = () => {
    DateTimePickerAndroid.open({
      mode: 'time',
      value: new Date(timeAt(Date.now(), hour, minute)),
      is24Hour: true,
      onChange: (event, date) => {
        if (event.type === 'set' && date) {
          setHour(date.getHours());
          setMinute(date.getMinutes());
        }
      },
    });
  };

  /** 把本地规则或云端抽槽的结果统一写入表单；低置信度字段用户可直接改。 */
  const applyParsed = (parsed: ParsedAppointment) => {
    if (parsed.name) setName(parsed.name);
    if (parsed.phone) setPhone(parsed.phone);
    if (parsed.address) setAddress(parsed.address);
    if (parsed.note && !note.trim()) setNote(parsed.note);
    if (parsed.serviceHint && types.length > 0) {
      const hint = parsed.serviceHint;
      const match = types.find((t) => hint.includes(t.name) || t.name.includes(hint));
      if (match) setServiceTypeId(match.id);
    }
    if (parsed.planDays && parsed.planDays >= PLAN_MIN && parsed.planDays <= PLAN_MAX) {
      setMode('multi');
      setPlanCount(parsed.planDays);
    }
    if (parsed.startAt) {
      const d = new Date(parsed.startAt);
      setDateOffset(Math.round((startOfDay(parsed.startAt) - startOfDay(Date.now())) / DAY_MS));
      setHour(d.getHours());
      setMinute(d.getMinutes());
    }
  };

  /** 智能填充：云端开启时先走 LLM 抽槽，失败或未配置自动回退本地规则，主流程永不被阻断。 */
  const runFill = async (raw: string) => {
    const text = raw.trim();
    if (!text) return;
    if (!aiReady) {
      applyParsed(parseQuickText(text));
      setAiHint('');
      return;
    }
    setBusy('fill');
    setAiHint('云端解析中…');
    try {
      const { parsed, fields } = await aiFill(aiCallConfig, text);
      if (fields > 0) {
        applyParsed(parsed);
        setAiHint(`云端已填充 ${fields} 项，请核对日期、时间与地址`);
      } else {
        applyParsed(parseQuickText(text));
        setAiHint('云端未提取到字段，已改用本地规则填充');
      }
    } catch (error) {
      applyParsed(parseQuickText(text));
      setAiHint(aiErrorText(error));
    } finally {
      setBusy('');
    }
  };

  const handleAudio = async (audioBase64: string) => {
    if (!voiceReady) return;
    setBusy('asr');
    setAiHint('正在转写语音…');
    try {
      const text = await transcribeAudio(aiCallConfig, audioBase64);
      setQuickText(text);
      setBusy('');
      await runFill(text);
    } catch (error) {
      setAiHint(`${aiErrorText(error, 'asr')}；也可在下方手输一句话后点智能填充`);
    } finally {
      setBusy('');
    }
  };

  /** 备注整理：仅规范记录事实；命中诊疗性表述会被拒绝，不生成医学建议。 */
  const handleNote = async () => {
    if (!noteReady || busy) return;
    const source = quickText.trim() || note.trim();
    if (!source) {
      setAiHint('先输入或说一段口述，再点「整理备注」');
      return;
    }
    setBusy('note');
    setAiHint('正在整理备注…');
    try {
      const result = await aiNote(aiCallConfig, source);
      if (result.ok && result.note) {
        setNote(result.note);
        setAiHint('已整理到备注，可继续修改');
      } else {
        setAiHint(noteRejectText(result.reason));
      }
    } catch (error) {
      const unauthorized = error instanceof Error && error.message === 'AI_UNAUTHORIZED';
      setAiHint(unauthorized ? '云端访问口令无效，请在设置中检查' : '备注整理暂时不可用，请稍后再试');
    } finally {
      setBusy('');
    }
  };

  const voice = useVoiceRecorder((audioBase64) => { void handleAudio(audioBase64); });

  const onParse = () => { void runFill(quickText); };

  const showSaveError = (error: unknown) => {
    Alert.alert('保存失败', error instanceof Error ? error.message : '请稍后重试');
  };

  const onSave = async () => {
    if (!name.trim()) { Alert.alert('请填写客户姓名'); return; }
    if (!serviceTypeId) { Alert.alert('请选择服务类型'); return; }
    const times = generateVisitTimes(startAt, mode === 'multi' ? planCount : 1, mode);
    const conflicts = await checkAppointmentConflicts(db, times);
    const detail = formatVisitConflicts(conflicts);

    const doSave = async () => {
      let customerId = matchedCustomerId;
      if (!customerId) {
        customerId = await createCustomer(db, {
          name: name.trim(),
          phone: phone.trim() || null,
          address: address.trim() || null,
        });
      }
      const type = types.find((t) => t.id === serviceTypeId);
      await createAppointment(db, {
        customer_id: customerId,
        service_type_id: serviceTypeId,
        service_type_name: type?.name ?? '未分类',
        mode,
        start_at: startAt,
        end_at: mode === 'multi' ? startAt + (planCount - 1) * DAY_MS : null,
        plan_count: mode === 'multi' ? planCount : 1,
        price_cents: type?.default_price_cents ?? 0,
        note: note.trim() || null,
      }, { conflictMode });
      router.back();
    };

    if (conflicts.length > 0 && conflictMode === 'block') {
      Alert.alert('预约时段冲突', `${detail}\n\n同一时段前后 30 分钟内已有上门，请调整日期或时间。`, [{ text: '知道了' }]);
      return;
    }
    if (conflicts.length > 0) {
      Alert.alert('预约时段冲突提醒', `${detail}\n\n仍要保存这笔预约吗？`, [
        { text: '返回修改', style: 'cancel' },
        { text: '仍要保存', style: 'destructive', onPress: () => { void doSave().catch(showSaveError); } },
      ]);
      return;
    }
    await doSave().catch(showSaveError);
  };

  return (
    <Screen back>
      <Card style={s.card}>
        {/* 核心字段一屏内完成：姓名与电话并排，减少纵向占用 */}
        <View style={s.twoCol}>
          <Field compact style={s.half} label="姓名" value={name} onChangeText={setName} placeholder="客户姓名" />
          <Field compact style={s.half} label="电话" value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="自动匹配老客户" />
        </View>
        {matchedCustomerId ? <Text style={s.hint}>已匹配老客户，地址与档案已带入</Text> : null}

        <Text style={s.label}>日期</Text>
        <Row>
          {DATE_CHIPS.map((label, idx) => <Chip key={label} label={label} selected={dateOffset === idx} onPress={() => setDateOffset(idx)} />)}
          <Chip label="自选日期" selected={dateOffset < 0 || dateOffset > 2} onPress={openDatePicker} icon="calendar-outline" />
        </Row>
        <Text style={s.selectedDay}>上门日期：{formatDate(startAt)}（{['日', '一', '二', '三', '四', '五', '六'][new Date(startAt).getDay()]}）</Text>

        <Text style={s.label}>时间</Text>
        <Row>
          {TIME_CHIPS.map((t) => <Chip key={t.label} label={t.label} selected={hour === t.hour && minute === t.minute} onPress={() => { setHour(t.hour); setMinute(t.minute); }} />)}
        </Row>
        <TouchableOpacity onPress={openTimePicker} style={s.timePicker}>
          <Text style={s.timePickerText}>自定义时间　{fmtTime(hour, minute)}　›</Text>
        </TouchableOpacity>

        <Field compact label="地点" value={address} onChangeText={setAddress} placeholder="如：望京SOHO 3号楼 502" />
        <Field compact label="备注" value={note} onChangeText={setNote} placeholder="选填" />

        <View style={s.divider} />
        <Row>
          {types.map((t) => (
            <Chip key={t.id} label={t.name} selected={serviceTypeId === t.id} onPress={() => setServiceTypeId(t.id)} />
          ))}
        </Row>
        <Row style={s.rowGap}>
          <Chip label="单次" selected={mode === 'single'} onPress={() => setMode('single')} />
          <Chip label="多天多次" selected={mode === 'multi'} onPress={() => setMode('multi')} />
        </Row>
        {mode === 'multi' ? (
          <View style={s.sliderBox}>
            <Text style={s.sliderLabel}>连续天数：{planCount} 天（{PLAN_MIN}–{PLAN_MAX}）</Text>
            <Slider
              minimumValue={PLAN_MIN}
              maximumValue={PLAN_MAX}
              step={1}
              value={planCount}
              onValueChange={(v) => setPlanCount(Math.round(v))}
              minimumTrackTintColor={c.primary}
              maximumTrackTintColor={c.border}
              thumbTintColor={c.primary}
              style={s.slider}
            />
          </View>
        ) : null}
      </Card>

      <PrimaryButton title="保存预约" onPress={() => { void onSave(); }} />

      <TouchableOpacity onPress={() => setQuickOpen((v) => !v)} style={s.quickToggle}>
        <Text style={s.quickToggleText}>通话时可用 · 语音 / 智能填充{aiReady ? ' · 云端' : ''}　{quickOpen ? '收起' : '展开 ›'}</Text>
      </TouchableOpacity>
      {quickOpen ? (
        <Card style={s.quickCard}>
          {voiceReady ? (
            <Row style={s.voiceRow}>
              <Chip
                label={voice.status === 'recording' ? `■ 停止并转写 ${voice.seconds}s` : (busy === 'asr' ? '转写中…' : '语音输入 ≤60秒')}
                selected={voice.status === 'recording'}
                onPress={() => {
                  if (busy === 'asr') return;
                  if (voice.status === 'denied') { setAiHint('未获得麦克风权限，请在系统设置中允许录音'); return; }
                  if (voice.status === 'recording') { void voice.stopRecording(); return; }
                  setAiHint('点一下说话，如：张姐 明天上午九点 望京SOHO 输液两小时');
                  void voice.startRecording();
                }}
              />
              <Text style={s.voiceTip}>{voice.status === 'recording' ? '正在聆听，说完点停止' : '说完自动转文字并填入下方'}</Text>
            </Row>
          ) : null}
          <Field compact label="一句话内容（可手输或语音转写）" value={quickText} onChangeText={setQuickText} multiline placeholder="例如：张姐 明天上午九点 望京SOHO 输液两小时" />
          <Row style={s.actionRow}>
            <View style={s.fillBtn}>
              <PrimaryButton title={busy === 'fill' ? '解析中…' : (aiReady ? '智能填充 · 云端' : '智能填充')} onPress={onParse} disabled={!quickText.trim() || busy !== ''} />
            </View>
            {noteReady ? (
              <View style={s.noteBtn}>
                <GhostButton title={busy === 'note' ? '整理中…' : '整理备注'} onPress={() => { void handleNote(); }} />
              </View>
            ) : null}
          </Row>
          {aiHint ? <Text style={s.aiHint}>{aiHint}</Text> : null}
          {noteReady ? <Text style={s.aiDisclaimer}>备注整理只归纳服务事实，不提供诊断、治疗方案或用药建议。</Text> : null}
          {!aiReady ? <Text style={s.aiDisclaimer}>当前为本机规则解析；在「设置 → 云端 AI」可启用语音转文字与更稳的字段提取。</Text> : null}
        </Card>
      ) : null}

      <TouchableOpacity onPress={() => router.back()} style={s.cancel}><Text style={s.cancelText}>取消</Text></TouchableOpacity>
    </Screen>
  );
}

function makeStyles(c: ReturnType<typeof useAppTheme>['c'], fs: (n: number) => number, spacing: { xs: number; sm: number; md: number; lg: number; xl: number }) {
  return StyleSheet.create({
    card: { padding: spacing.md, marginBottom: spacing.sm },
    twoCol: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start' },
    half: { flex: 1 },
    label: { color: c.muted, fontSize: fs(12), marginTop: spacing.sm, marginBottom: 4 },
    hint: { color: c.success, fontSize: fs(12), marginBottom: spacing.xs },
    selectedDay: { color: c.accent, fontSize: fs(12), marginTop: 4 },
    timePicker: { alignSelf: 'flex-start', paddingVertical: 2, marginBottom: spacing.xs },
    timePickerText: { color: c.primary, fontSize: fs(13) },
    divider: { height: 1, backgroundColor: c.border, marginVertical: spacing.sm },
    rowGap: { marginTop: spacing.sm },
    sliderBox: { marginTop: spacing.sm },
    sliderLabel: { color: c.text, fontSize: fs(13), marginBottom: 2 },
    slider: { width: '100%', height: 32 },
    quickToggle: { alignSelf: 'center', paddingVertical: 8 },
    quickToggleText: { color: c.muted, fontSize: fs(12) },
    quickCard: { padding: spacing.md, marginBottom: 0 },
    voiceRow: { marginBottom: spacing.xs, gap: spacing.sm },
    voiceTip: { color: c.muted, fontSize: fs(11), flexShrink: 1 },
    actionRow: { alignItems: 'center' },
    fillBtn: { flex: 1 },
    noteBtn: { marginTop: spacing.sm },
    aiHint: { color: c.primary, fontSize: fs(12), marginTop: spacing.xs },
    aiDisclaimer: { color: c.muted, fontSize: fs(11), marginTop: spacing.xs, lineHeight: 15 },
    cancel: { alignItems: 'center', paddingVertical: 6 },
    cancelText: { color: c.muted, fontSize: fs(13) },
  });
}
