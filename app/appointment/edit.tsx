import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import Slider from '@react-native-community/slider';
import { Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Card, Chip, Field, GhostButton, Loading, PrimaryButton, Row, Screen } from '../../src/components/ui.tsx';
import { checkAppointmentConflicts, deleteAppointment, getAppointmentDetail, updateAppointment } from '../../src/dao/appointments.ts';
import { listServiceTypes } from '../../src/dao/serviceTypes.ts';
import type { AppointmentDetail, AppointmentMode, ServiceType } from '../../src/db/types.ts';
import { reconcileVisitPlan } from '../../src/domain/appointmentEdit.ts';
import { formatVisitConflicts } from '../../src/domain/conflict.ts';
import { DATE_CHIPS, TIME_CHIPS, PLAN_MIN, PLAN_MAX } from '../../src/domain/options.ts';
import { useAppTheme } from '../../src/hooks/useAppTheme.ts';
import { useSettingsStore } from '../../src/store/settings.ts';
import { DAY_MS, formatDate, formatTime, startOfDay, timeAt } from '../../src/utils/date.ts';

function fmtTime(hour: number, minute: number): string {
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

export default function EditAppointmentScreen() {
  const db = useSQLiteContext();
  const { c, fs, spacing } = useAppTheme();
  const s = useMemo(() => makeStyles(c, fs, spacing), [c, fs, spacing]);
  const params = useLocalSearchParams<{ id: string }>();
  const id = String(params.id ?? '');
  const conflictMode = useSettingsStore((st) => st.conflictMode);

  const [detail, setDetail] = useState<AppointmentDetail | null>(null);
  const [types, setTypes] = useState<ServiceType[]>([]);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [note, setNote] = useState('');
  const [dateOffset, setDateOffset] = useState(0);
  const [hour, setHour] = useState(6);
  const [minute, setMinute] = useState(0);
  const [mode, setMode] = useState<AppointmentMode>('single');
  const [planCount, setPlanCount] = useState(3);
  const [serviceTypeId, setServiceTypeId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(() => {
    void Promise.all([
      getAppointmentDetail(db, id),
      listServiceTypes(db),
    ]).then(([data, allTypes]) => {
      setDetail(data);
      setTypes(allTypes);
      if (!data) return;
      setName(data.customer_name);
      setPhone(data.customer_phone ?? '');
      setAddress(data.customer_address ?? '');
      setNote(data.note ?? '');
      const d = new Date(data.start_at);
      setDateOffset(Math.round((startOfDay(data.start_at) - startOfDay(Date.now())) / DAY_MS));
      setHour(d.getHours());
      setMinute(d.getMinutes());
      setMode(data.mode);
      setPlanCount(Math.max(PLAN_MIN, Math.min(PLAN_MAX, data.plan_count)));
      setServiceTypeId(data.service_type_id ?? (allTypes.find((t) => t.name === data.service_type_name)?.id ?? null));
    });
  }, [db, id]);

  useFocusEffect(useCallback(() => { load(); return () => undefined; }, [load]));

  useEffect(() => {
    if (types.length > 0 && !serviceTypeId) setServiceTypeId(types[0].id);
  }, [types, serviceTypeId]);

  if (!detail) return <Screen back><Loading /></Screen>;

  const paid = detail.pay_status === 'paid';
  const hasHistory = detail.visits.some((v) => v.status !== 'planned');
  const startAt = timeAt(Date.now() + dateOffset * DAY_MS, hour, minute);

  const openDatePicker = () => {
    DateTimePickerAndroid.open({
      mode: 'date',
      value: new Date(startAt),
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

  const onSave = async () => {
    if (!name.trim()) { Alert.alert('请填写客户姓名'); return; }
    if (!paid && !serviceTypeId) { Alert.alert('请选择服务类型'); return; }

    // 仅对待服务时段做撞单预检，已完成/跳过的历史记录不参与。
    let conflictText = '';
    if (!paid) {
      const plan = reconcileVisitPlan({
        existing: detail.visits,
        mode,
        planCount: mode === 'multi' ? planCount : 1,
        startAt,
        paid: false,
        cancelled: detail.status === 'cancelled',
      });
      const byId = new Map(detail.visits.map((v) => [v.id, v]));
      const candidateTimes = [
        ...plan.keep.filter((v) => byId.get(v.id)?.status === 'planned').map((v) => v.scheduled_at),
        ...plan.add.map((v) => v.scheduled_at),
      ];
      conflictText = formatVisitConflicts(await checkAppointmentConflicts(db, candidateTimes, id));
    }
    if (conflictText && conflictMode === 'block') {
      Alert.alert('预约时段冲突', `${conflictText}\n\n同一时段前后 30 分钟内已有上门，请调整日期或时间。`, [{ text: '知道了' }]);
      return;
    }

    const doSave = async () => {
      setSaving(true);
      try {
        await updateAppointment(db, id, {
          customerName: name.trim(),
          customerPhone: phone.trim() || null,
          customerAddress: address.trim() || null,
          note: note.trim() || null,
          ...(paid ? {} : {
            serviceTypeId,
            serviceTypeName: types.find((t) => t.id === serviceTypeId)?.name ?? detail.service_type_name,
            priceCents: types.find((t) => t.id === serviceTypeId)?.default_price_cents ?? detail.price_cents,
            startAt,
            mode,
            planCount: mode === 'multi' ? planCount : 1,
          }),
        }, { conflictMode });
        router.back();
      } catch (error) {
        Alert.alert('保存失败', error instanceof Error ? error.message : '请稍后重试');
      } finally {
        setSaving(false);
      }
    };

    if (conflictText) {
      Alert.alert('预约时段冲突提醒', `${conflictText}\n\n仍要保存修改吗？`, [
        { text: '返回修改', style: 'cancel' },
        { text: '仍要保存', style: 'destructive', onPress: () => { void doSave(); } },
      ]);
      return;
    }
    await doSave();
  };

  const onDeleteWhole = () => {
    Alert.alert(
      '删除整笔预约？',
      `将同时删除 ${name} 的全部 ${detail.plan_count} 次上门记录；进入回收站后 7 天内可恢复。`,
      [
        { text: '取消', style: 'cancel' },
        {
          text: '删除整笔', style: 'destructive',
          onPress: () => {
            void deleteAppointment(db, id).then(() => router.back()).catch((e: unknown) => {
              Alert.alert('无法删除', e instanceof Error ? e.message : '操作失败');
            });
          },
        },
      ],
    );
  };

  const selectedDayText = `${formatDate(startAt)}（${['日', '一', '二', '三', '四', '五', '六'][new Date(startAt).getDay()]}）`;

  return (
    <Screen back>
      <Card style={s.card}>
        {paid ? <Text style={s.paidTip}>已收款预约仅可修改姓名、电话、地址与备注；日期、次数与费用已锁定。</Text> : null}
        <View style={s.twoCol}>
          <Field compact style={s.half} label="姓名" value={name} onChangeText={setName} placeholder="客户姓名" />
          <Field compact style={s.half} label="电话" value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
        </View>
        <Field compact label="地点" value={address} onChangeText={setAddress} />
        <Field compact label="备注" value={note} onChangeText={setNote} />

        {!paid ? (
          <>
            <View style={s.divider} />
            <Text style={s.label}>服务类型</Text>
            <Row>
              {types.map((t) => (
                <Chip key={t.id} label={t.name} selected={serviceTypeId === t.id} onPress={() => setServiceTypeId(t.id)} />
              ))}
            </Row>

            <Text style={s.label}>首次上门日期</Text>
            <Row>
              {DATE_CHIPS.map((label, idx) => (
                <Chip key={label} label={label} selected={dateOffset === idx} onPress={() => setDateOffset(idx)} />
              ))}
              <Chip label="自选日期" selected={dateOffset < 0 || dateOffset > 2} onPress={openDatePicker} icon="calendar-outline" />
            </Row>
            <Text style={s.selectedDay}>当前日期：{selectedDayText}</Text>

            <Text style={s.label}>时间</Text>
            <Row>
              {TIME_CHIPS.map((t) => (
                <Chip key={t.label} label={t.label} selected={hour === t.hour && minute === t.minute} onPress={() => { setHour(t.hour); setMinute(t.minute); }} />
              ))}
            </Row>
            <TouchableOpacity onPress={openTimePicker} style={s.timePicker}>
              <Text style={s.timePickerText}>自定义时间　{fmtTime(hour, minute)}　›</Text>
            </TouchableOpacity>

            <Text style={s.label}>服务次数</Text>
            <Row>
              <Chip label="单次" selected={mode === 'single'} onPress={() => setMode('single')} />
              <Chip label="多天多次" selected={mode === 'multi'} onPress={() => setMode('multi')} />
            </Row>
            {mode === 'multi' ? (
              <View style={s.sliderBox}>
                <Text style={s.sliderLabel}>连续天数：{planCount} 天（{PLAN_MIN}–{PLAN_MAX}）</Text>
                <Slider
                  minimumValue={PLAN_MIN} maximumValue={PLAN_MAX} step={1} value={planCount}
                  onValueChange={(v) => setPlanCount(Math.round(v))}
                  minimumTrackTintColor={c.primary} maximumTrackTintColor={c.border} thumbTintColor={c.primary}
                  style={s.slider}
                />
              </View>
            ) : null}
            {hasHistory ? <Text style={s.hint}>已完成或已跳过的历史上门会保留原始时间，仅调整待服务次数。</Text> : null}
          </>
        ) : null}
      </Card>

      <PrimaryButton title={saving ? '保存中…' : '保存修改'} onPress={() => { void onSave(); }} disabled={saving} />
      <GhostButton title="删除整笔预约" danger icon="trash-outline" onPress={onDeleteWhole} />
    </Screen>
  );
}

function makeStyles(c: ReturnType<typeof useAppTheme>['c'], fs: (n: number) => number, spacing: { xs: number; sm: number; md: number; lg: number; xl: number }) {
  return StyleSheet.create({
    card: { padding: spacing.md },
    twoCol: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start' },
    half: { flex: 1 },
    divider: { height: 1, backgroundColor: c.border, marginVertical: spacing.sm },
    label: { color: c.muted, fontSize: fs(12), marginTop: spacing.sm, marginBottom: 4 },
    selectedDay: { color: c.accent, fontSize: fs(12), marginTop: 4 },
    timePicker: { alignSelf: 'flex-start', paddingVertical: 4 },
    timePickerText: { color: c.primary, fontSize: fs(13) },
    sliderBox: { marginTop: spacing.sm },
    sliderLabel: { color: c.text, fontSize: fs(13) },
    slider: { width: '100%', height: 32 },
    hint: { color: c.muted, fontSize: fs(11), marginTop: spacing.sm, lineHeight: 16 },
    paidTip: { color: c.warning, fontSize: fs(12), marginBottom: spacing.sm, lineHeight: 18 },
  });
}
