import React, { useMemo, useState } from 'react';
import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { useSQLiteContext } from 'expo-sqlite';
import { Alert, StyleSheet, Text } from 'react-native';
import { Card, Field, GhostButton, PrimaryButton, Screen, SectionTitle } from '../../src/components/ui.tsx';
import type { SQLiteBindValue, SQLiteDatabase } from 'expo-sqlite';
import { TABLE_NAMES } from '../../src/db/schema.ts';
import { createBackup, describeBackup, parseBackup, sanitizeBackupRows } from '../../src/domain/backup.ts';
import { useAppTheme } from '../../src/hooks/useAppTheme.ts';

async function readAllTables(db: SQLiteDatabase): Promise<Record<string, unknown[]>> {
  const tables: Record<string, unknown[]> = {};
  for (const name of TABLE_NAMES) {
    tables[name] = await db.getAllAsync(`SELECT * FROM ${name}`);
  }
  return tables;
}

async function writeBackupFile(tables: Record<string, unknown[]>, prefix: string): Promise<File> {
  const json = createBackup(tables);
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const file = new File(Paths.document, `${prefix}-${stamp}.json`);
  file.create({ overwrite: true });
  await file.write(json);
  return file;
}

export default function BackupScreen() {
  const db = useSQLiteContext();
  const { c, fs } = useAppTheme();
  const s = useMemo(() => makeStyles(c, fs), [c, fs]);
  const [text, setText] = useState('');
  const [message, setMessage] = useState('');
  const [summary, setSummary] = useState('');
  const [exportPath, setExportPath] = useState('');
  const [busy, setBusy] = useState(false);

  const doExport = async () => {
    setBusy(true);
    try {
      const tables = await readAllTables(db);
      const file = await writeBackupFile(tables, 'backup');
      setExportPath(file.uri);
      setMessage('备份文件已生成，请妥善保管（含客户姓名、电话与地址）');
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(file.uri, {
          mimeType: 'application/json',
          UTI: 'public.json',
          dialogTitle: '保存预约备份（含客户信息，勿传公开群）',
        });
      } else {
        setMessage('当前系统不支持分享，备份已保存在本机文档目录');
      }
    } catch (error) {
      Alert.alert('导出失败', error instanceof Error ? error.message : '请稍后重试');
    } finally {
      setBusy(false);
    }
  };

  const pickFile = async () => {
    setBusy(true);
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['application/json', 'text/plain', '*/*'],
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (result.canceled || !result.assets?.length) return;
      const asset = result.assets[0];
      const content = await new File(asset.uri).text();
      setText(content);
      const check = parseBackup(content);
      if (!check.ok) {
        setSummary('');
        setMessage(`文件校验失败：${check.error}`);
      } else {
        setSummary(`${asset.name} · ${describeBackup(check.data)}`);
        setMessage('已读取备份文件，核对摘要后点「校验并导入」');
      }
    } catch (error) {
      Alert.alert('读取文件失败', error instanceof Error ? error.message : '请重新选择文件');
    } finally {
      setBusy(false);
    }
  };

  const doImport = () => {
    const result = parseBackup(text);
    if (!result.ok) { Alert.alert('导入失败', result.error); return; }
    const backupData = result.data;
    setSummary(describeBackup(backupData));
    Alert.alert(
      '确认导入？',
      `将先自动备份当前数据，再用「${describeBackup(backupData)}」覆盖全部内容。`,
      [
        { text: '返回' },
        { text: '备份并覆盖导入', style: 'destructive', onPress: () => { void applyImport(); } },
      ],
    );

    async function applyImport() {
      setBusy(true);
      try {
        // 覆盖前强制做一次安全备份；失败则中止导入，避免不可恢复的数据丢失。
        const current = await readAllTables(db);
        const safety = await writeBackupFile(current, 'backup-before-import');
        const clean = sanitizeBackupRows(backupData.tables);
        await db.withTransactionAsync(async () => {
          for (const name of TABLE_NAMES) {
            await db.runAsync(`DELETE FROM ${name}`);
            const rows = clean[name];
            for (const row of rows) {
              const keys = Object.keys(row);
              if (keys.length === 0) continue;
              const placeholders = keys.map(() => '?').join(',');
              await db.runAsync(
                `INSERT INTO ${name} (${keys.join(',')}) VALUES (${placeholders})`,
                ...keys.map((key) => row[key] as SQLiteBindValue),
              );
            }
          }
        });
        setMessage(`导入成功，数据已完整恢复；导入前快照：${safety.name}`);
      } catch (error) {
        Alert.alert('导入失败', error instanceof Error ? error.message : '未知错误');
      } finally {
        setBusy(false);
      }
    }
  };

  return (
    <Screen back>
      <SectionTitle>导出备份</SectionTitle>
      <Card>
        <Text style={s.hint}>App 数据只存本机。请定期导出并保存到微信收藏、网盘或文件管理；卸载或清除数据会导致丢失。备份含客户信息，请勿发到公开群。</Text>
        <PrimaryButton title={busy ? '处理中…' : '导出并分享备份文件'} onPress={() => { void doExport(); }} disabled={busy} />
        {exportPath ? <Text style={s.path}>本机副本：{exportPath}</Text> : null}
      </Card>
      <SectionTitle>从备份恢复</SectionTitle>
      <Card>
        <Text style={s.hint}>选择此前导出的 .json 备份文件，导入前会自动为当前数据再存一份快照。</Text>
        <GhostButton title={busy ? '读取中…' : '从文件选择备份'} icon="folder-open-outline" onPress={() => { void pickFile(); }} />
        <Field label="或粘贴备份 JSON 内容" value={text} onChangeText={(v) => { setText(v); setSummary(''); }} multiline placeholder="也可直接选择备份文件，无需手动粘贴" />
        {summary ? <Text style={s.summary}>{summary}</Text> : null}
        <PrimaryButton title="校验并导入" onPress={doImport} disabled={!text.trim() || busy} />
      </Card>
      {message ? <Text style={s.message}>{message}</Text> : null}
    </Screen>
  );
}

function makeStyles(c: ReturnType<typeof useAppTheme>['c'], fs: (n: number) => number) {
  return StyleSheet.create({
    hint: { color: c.muted, fontSize: fs(13), lineHeight: 20, marginBottom: 12 },
    path: { color: c.muted, fontSize: fs(11), marginTop: 10 },
    summary: { color: c.accent, fontSize: fs(12), marginTop: 8 },
    message: { color: c.primary, fontSize: fs(14), textAlign: 'center', marginVertical: 16 },
  });
}
