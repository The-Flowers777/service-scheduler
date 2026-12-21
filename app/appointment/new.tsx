import React, { useEffect, useMemo, useState } from 'react';
import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import Slider from '@react-native-community/slider';
import { Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Card, Chip, Field, PrimaryButton, Row, Screen, SectionTitle } from '../../src/components/ui.tsx';
import { createAppointment } from '../../src/dao/appointments.ts';
import { createCustomer, findCustomerByPhone } from '../../src/dao/customers.ts';
import { listServiceTypes } from '../../src/dao/serviceTypes.ts';
import type { AppointmentMode, ServiceType } from '../../src/db/types.ts';
import { parseQuickText } from '../../src/domain/parser.ts';
import { DATE_CHIPS, TIME_CHIPS, PLAN_MIN, PLAN_MAX, PLAN_DEFAULT } from '../../src/domain/options.ts';
import { colors, spacing } from '../../src/theme.ts';
import { DAY_MS, startOfDay, timeAt } from '../../src/utils/date.ts';
import { yuanToCents } from '../../src/utils/money.ts';

function fmtTime(hour: number, minute: number): string {
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

export default function NewAppointmentScreen() {
  const db = useSQLiteContext();
  const [quickText, setQuickText] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [dateOffset, setDateOffset] = useState(0);
  const [hour, setHour] = useState(6);
  const [minute, setMinute] = useState(0);
  const [mode, setMode] = useState<AppointmentMode>('single');
  const [planCount, setPlanCount] = useState(PLAN_DEFAULT);
  const [price, setPrice] = useState('');
  const [note, setNote] = useState('');
  const [types, setTypes] = useState<ServiceType[]>([]);
  const [serviceTypeId, setServiceTypeId] = useState<string | null>(null);
  const [matchedCustomerId, setMatchedCustomerId] = useState<string | null>(null);

  const startAt = useMemo(() => timeAt(Date.now() + dateOffset * DAY_MS, hour, minute), [dateOffset, hour, minute]);

  useEffect(() => { void listServiceTypes(db).then((data) => setTypes(data)); }, [db]);
  useEffect(() => {
    if (types.length > 0 && !serviceTypeId) {
      setServiceTypeId(types[0].id);
      setPrice((types[0].default_price_cents / 100).toFixed(2));
    }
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

  const onParse = async () => {
    if (!quickText.trim()) return;
    const parsed = parseQuickText(quickText);
    if (parsed.name) setName(parsed.name);
    if (parsed.phone) setPhone(parsed.phone);
    if (parsed.address) setAddress(parsed.address);
    if (parsed.durationHintMin && types.length > 0) {
      const match = types.find((t) => parsed.serviceHint && (t.name.includes(parsed.serviceHint) || parsed.serviceHint.includes(t.name)));
      if (match) { setServiceTypeId(match.id); setPrice((match.default_price_cents / 100).toFixed(2)); }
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
      price_cents: yuanToCents(Number(price) || 0),
      note: note.trim() || null,
    });
    router.back();
  };

  return (
    <Screen title="记预约">
      <Card>
        <Text style={styles.sub}>一句话速填（通话时粘贴或手打）</Text>
        <Field label="例如：张姐 明天下午三点 望京SOHO 输液两小时" value={quickText} onChangeText={setQuickText} multiline />
        <PrimaryButton title="智能填充" onPress={() => { void onParse(); }} disabled={!quickText.trim()} />
      </Card>

      <SectionTitle>客户</SectionTitle>
      <Card>
        <Field label="姓名" value={name} onChangeText={setName} placeholder="客户姓名" />
        <Field label="电话" value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="手机号，可自动匹配老客户" />
        {matchedCustomerId ? <Text style={styles.hint}>已匹配老客户，地址和档案将自动带入</Text> : null}
      </Card>

      <SectionTitle>日期与时间</SectionTitle>
      <Card>
        <Row>
          {DATE_CHIPS.map((label, idx) => <Chip key={label} label={label} selected={dateOffset === idx} onPress={() => setDateOffset(idx)} />)}
        </Row>
        <Row>
          {TIME_CHIPS.map((t) => <Chip key={t.label} label={t.label} selected={hour === t.hour && minute === t.minute} onPress={() => { setHour(t.hour); setMinute(t.minute); }} />)}
        </Row>
        <TouchableOpacity onPress={openTimePicker} style={styles.timePicker}>
          <Text style={styles.timePickerText}>自定义时间　{fmtTime(hour, minute)}　›</Text>
        </TouchableOpacity>
      </Card>

      <SectionTitle>地点与服务</SectionTitle>
      <Card>
        <Field label="地址（纯文字）" value={address} onChangeText={setAddress} placeholder="如：望京SOHO 3号楼 502" />
        <Row>
          {types.map((t) => (
            <Chip key={t.id} label={t.name} selected={serviceTypeId === t.id} onPress={() => { setServiceTypeId(t.id); setPrice((t.default_price_cents / 100).toFixed(2)); }} />
          ))}
        </Row>
        <Row>
          <Chip label="单次" selected={mode === 'single'} onPress={() => setMode('single')} />
          <Chip label="多天多次" selected={mode === 'multi'} onPress={() => setMode('multi')} />
        </Row>
        {mode === 'multi' ? (
          <View style={styles.sliderBox}>
            <Text style={styles.sliderLabel}>连续天数 / 次数：{planCount} 天（{PLAN_MIN}–{PLAN_MAX}）</Text>
            <Slider
              minimumValue={PLAN_MIN}
              maximumValue={PLAN_MAX}
              step={1}
              value={planCount}
              onValueChange={(v) => setPlanCount(Math.round(v))}
              minimumTrackTintColor={colors.primary}
              maximumTrackTintColor={colors.border}
              thumbTintColor={colors.primary}
              style={styles.slider}
            />
          </View>
        ) : null}
        <Field label="单价（元）" value={price} onChangeText={setPrice} keyboardType="numeric" />
        <Field label="备注" value={note} onChangeText={setNote} multiline />
      </Card>

      <PrimaryButton title="保存预约" onPress={() => { void onSave(); }} />
      <TouchableOpacity onPress={() => router.back()} style={styles.cancel}><Text style={styles.cancelText}>取消</Text></TouchableOpacity>
    </Screen>
  );
}

const styles = StyleSheet.create({
  sub: { color: colors.text, fontSize: 15, fontWeight: '600', marginBottom: 12 },
  hint: { color: colors.success, fontSize: 13, marginBottom: 8 },
  timePicker: { alignSelf: 'flex-start', paddingVertical: 8, marginTop: spacing.xs },
  timePickerText: { color: colors.primary, fontSize: 14 },
  sliderBox: { marginTop: spacing.sm, marginBottom: spacing.md },
  sliderLabel: { color: colors.text, fontSize: 14, marginBottom: spacing.sm },
  slider: { width: '100%', height: 40 },
  cancel: { alignItems: 'center', paddingVertical: 16 },
  cancelText: { color: colors.muted, fontSize: 14 },
});
