import React, { useMemo, useState } from 'react';
import { File, Paths } from 'expo-file-system';
import { useSQLiteContext } from 'expo-sqlite';
import { Alert, StyleSheet, Text } from 'react-native';
import { Card, Field, GhostButton, PrimaryButton, Screen, SectionTitle } from '../../src/components/ui.tsx';
import type { SQLiteBindValue } from 'expo-sqlite';
import { TABLE_NAMES } from '../../src/db/schema.ts';
import { createBackup, parseBackup } from '../../src/domain/backup.ts';
import { useAppTheme } from '../../src/hooks/useAppTheme.ts';

export default function BackupScreen() {
  const db = useSQLiteContext();
  const { c, fs } = useAppTheme();
  const s = useMemo(() => makeStyles(c, fs), [c, fs]);
  const [text, setText] = useState('');
  const [message, setMessage] = useState('');
  const [exportPath, setExportPath] = useState('');

  const doExport = async () => {
    const tables: Record<string, unknown[]> = {};
    for (const name of TABLE_NAMES) {
      tables[name] = await db.getAllAsync(`SELECT * FROM ${name}`);
    }
    const json = createBackup(tables);
    const file = new File(Paths.document, `backup-${Date.now()}.json`);
    file.create({ overwrite: true });
    file.write(json);
    setExportPath(file.uri);
    setText(json);
    setMessage('导出完成，请妥善保管文件（含客户信息）');
  };

  const doImport = async () => {
    const result = parseBackup(text);
    if (!result.ok) { Alert.alert('导入失败', result.error); return; }
    const backupData = result.data;
    Alert.alert('确认导入？', '将覆盖当前全部数据，操作不可撤销。', [
      { text: '返回' },
      { text: '覆盖导入', style: 'destructive', onPress: () => { void applyImport(); } },
    ]);

    async function applyImport() {
      try {
        await db.withTransactionAsync(async () => {
          for (const name of TABLE_NAMES) {
            await db.runAsync(`DELETE FROM ${name}`);
            const rows = backupData.tables[name] as Record<string, unknown>[];
            for (const row of rows) {
              const keys = Object.keys(row);
              const placeholders = keys.map(() => '?').join(',');
              await db.runAsync(
                `INSERT INTO ${name} (${keys.join(',')}) VALUES (${placeholders})`,
                ...keys.map((key) => row[key] as SQLiteBindValue),
              );
            }
          }
        });
        setMessage('导入成功，数据已完整恢复');
      } catch (error) {
        Alert.alert('导入失败', error instanceof Error ? error.message : '未知错误');
      }
    }
  };

  return (
    <Screen title="导入导出">
      <SectionTitle>导出备份</SectionTitle>
      <Card>
        <Text style={s.hint}>App 数据只存本机。请定期导出并妥善保存文件，卸载或清除数据会导致丢失。</Text>
        <PrimaryButton title="导出到文件" onPress={() => { void doExport(); }} />
        {exportPath ? <Text style={s.path}>{exportPath}</Text> : null}
      </Card>
      <SectionTitle>从备份恢复</SectionTitle>
      <Card>
        <Field label="粘贴备份 JSON 内容" value={text} onChangeText={setText} multiline />
        <PrimaryButton title="校验并导入" onPress={() => { void doImport(); }} disabled={!text.trim()} />
      </Card>
      {message ? <Text style={s.message}>{message}</Text> : null}
    </Screen>
  );
}

function makeStyles(c: ReturnType<typeof useAppTheme>['c'], fs: (n: number) => number) {
  return StyleSheet.create({
    hint: { color: c.muted, fontSize: fs(13), lineHeight: 20, marginBottom: 12 },
    path: { color: c.success, fontSize: fs(12), marginTop: 10 },
    message: { color: c.primary, fontSize: fs(14), textAlign: 'center', marginVertical: 16 },
  });
}
