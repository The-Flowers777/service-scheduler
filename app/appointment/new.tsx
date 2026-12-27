import React, { useEffect, useMemo, useState } from 'react';
import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import Slider from '@react-native-community/slider';
import { Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Card, Chip, Field, PrimaryButton, Row, Screen } from '../../src/components/ui.tsx';
import { createAppointment } from '../../src/dao/appointments.ts';
import { createCustomer, findCustomerByPhone } from '../../src/dao/customers.ts';
import { listServiceTypes } from '../../src/dao/serviceTypes.ts';
import type { AppointmentMode, ServiceType } from '../../src/db/types.ts';
import { parseQuickText } from '../../src/domain/parser.ts';
import { DATE_CHIPS, TIME_CHIPS, PLAN_MIN, PLAN_MAX, PLAN_DEFAULT } from '../../src/domain/options.ts';
import { useAppTheme } from '../../src/hooks/useAppTheme.ts';
import { DAY_MS, startOfDay, timeAt } from '../../src/utils/date.ts';

function fmtTime(hour: number, minute: number): string {
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

export default function NewAppointmentScreen() {
  const db = useSQLiteContext();
  const { c, fs, spacing } = useAppTheme();
  const s = useMemo(() => makeStyles(c, fs, spacing), [c, fs, spacing]);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [dateOffset, setDateOffset] = useState(0);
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

  const startAt = useMemo(() => timeAt(Date.now() + dateOffset * DAY_MS, hour, minute), [dateOffset, hour, minute]);

  useEffect(() => { void listServiceTypes(db).then((data) => setTypes(data)); }, [db]);
  useEffect(() => {
    if (types.length > 0 && !serviceTypeId) setServiceTypeId(types[0].id);
  }, [types, serviceTypeId]);
  useEffect(() => {
    if (phone.replace(/\D/g, '').length < 7) return;
    void findCustomerByPhone(db, phone.trim()).then((customer) => {
      if (!customer) { setMatchedCustomerId(null); return; }
      setMatchedCustomerId(customer.id);
      setName(customer.name);
      setAddress(customer.address ?? '');
    });
  }, [db, phone]);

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

  const onParse = () => {
    if (!quickText.trim()) return;
    const parsed = parseQuickText(quickText);
    if (parsed.name) setName(parsed.name);
    if (parsed.phone) setPhone(parsed.phone);
    if (parsed.address) setAddress(parsed.address);
    if (parsed.durationHintMin && types.length > 0) {
      const match = types.find((t) => parsed.serviceHint && (t.name.includes(parsed.serviceHint) || parsed.serviceHint.includes(t.name)));
      if (match) setServiceTypeId(match.id);
    }
    if (parsed.startAt) {
      const d = new Date(parsed.startAt);
      setDateOffset(Math.round((startOfDay(parsed.startAt) - startOfDay(Date.now())) / DAY_MS));
      setHour(d.getHours());
      setMinute(d.getMinutes());
    }
  };

  const onSave = async () => {
    if (!name.trim()) { Alert.alert('请填写客户姓名'); return; }
    if (!serviceTypeId) { Alert.alert('请选择服务类型'); return; }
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
    });
    router.back();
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
        </Row>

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
        <Text style={s.quickToggleText}>通话时可用 · 一句话智能填充　{quickOpen ? '收起' : '展开 ›'}</Text>
      </TouchableOpacity>
      {quickOpen ? (
        <Card style={s.quickCard}>
          <Field compact label="例如：张姐 明天上午九点 望京SOHO 输液两小时" value={quickText} onChangeText={setQuickText} multiline />
          <PrimaryButton title="智能填充" onPress={onParse} disabled={!quickText.trim()} />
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
    cancel: { alignItems: 'center', paddingVertical: 6 },
    cancelText: { color: c.muted, fontSize: fs(13) },
  });
}
