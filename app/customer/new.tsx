import React, { useState } from 'react';
import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { Alert } from 'react-native';
import { Field, PrimaryButton, Screen, SectionTitle } from '../../src/components/ui.tsx';
import { createCustomer } from '../../src/dao/customers.ts';

export default function NewCustomerScreen() {
  const db = useSQLiteContext();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [routeSeq, setRouteSeq] = useState('0');
  const [note, setNote] = useState('');

  const save = async () => {
    if (!name.trim()) { Alert.alert('请填写客户姓名'); return; }
    await createCustomer(db, {
      name: name.trim(),
      phone: phone.trim() || null,
      address: address.trim() || null,
      route_seq: Number(routeSeq) || 0,
      note: note.trim() || null,
    });
    router.back();
  };

  return (
    <Screen title="新建客户">
      <SectionTitle>基本信息</SectionTitle>
      <Field label="姓名" value={name} onChangeText={setName} />
      <Field label="电话" value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
      <Field label="地址（纯文字）" value={address} onChangeText={setAddress} />
      <Field label="路线序号（数字越小越靠前）" value={routeSeq} onChangeText={setRouteSeq} keyboardType="numeric" />
      <Field label="备注" value={note} onChangeText={setNote} multiline />
      <PrimaryButton title="保存客户" onPress={() => { void save(); }} />
    </Screen>
  );
}
