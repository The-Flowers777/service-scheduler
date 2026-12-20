import { TABLE_NAMES } from '../db/schema.ts';

export interface BackupData {
  schemaVersion: number;
  exportedAt: number;
  tables: Record<string, unknown[]>;
}

export type ParseBackupResult =
  | { ok: true; data: BackupData }
  | { ok: false; error: string };

export function createBackup(
  tables: Record<string, unknown[]>,
  schemaVersion = 1,
  now: number = Date.now(),
): string {
  const payload: BackupData = {
    schemaVersion,
    exportedAt: now,
    tables: Object.fromEntries(TABLE_NAMES.map((name) => [name, tables[name] ?? []])),
  };
  return JSON.stringify(payload, null, 2);
}

/** 导入校验：版本兼容 + 必需表齐全 + 每项是数组，失败给出明确错误。 */
export function parseBackup(text: string): ParseBackupResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, error: '文件不是合法的 JSON，可能已损坏' };
  }
  if (!parsed || typeof parsed !== 'object') return { ok: false, error: '备份文件结构不正确' };
  const obj = parsed as Partial<BackupData>;
  if (obj.schemaVersion !== 1) {
    return { ok: false, error: `不支持的备份版本：${String(obj.schemaVersion)}` };
  }
  if (!obj.tables || typeof obj.tables !== 'object') return { ok: false, error: '缺少 tables 字段' };
  for (const name of TABLE_NAMES) {
    if (!Array.isArray((obj.tables as Record<string, unknown>)[name])) {
      return { ok: false, error: `备份缺少数据表：${name}` };
    }
  }
  return { ok: true, data: obj as BackupData };
}
