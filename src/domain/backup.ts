import { TABLE_COLUMNS, TABLE_NAMES } from '../db/schema.ts';

/** 备份格式版本：v3 对应软删除/回收站表结构；v1/v2 备份仍可导入并自动补齐或剔除列。 */
export const BACKUP_FORMAT_VERSION = 3;
export const SUPPORTED_BACKUP_VERSIONS = [1, 2, 3] as const;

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
  schemaVersion = BACKUP_FORMAT_VERSION,
  now: number = Date.now(),
): string {
  const payload: BackupData = {
    schemaVersion,
    exportedAt: now,
    tables: Object.fromEntries(TABLE_NAMES.map((name) => [name, tables[name] ?? []])),
  };
  return JSON.stringify(payload, null, 2);
}

/** 导入校验：版本兼容 + 必需表齐全 + 每项是数组且每行为对象，失败给出明确错误。 */
export function parseBackup(text: string): ParseBackupResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, error: '文件不是合法的 JSON，可能已损坏' };
  }
  if (!parsed || typeof parsed !== 'object') return { ok: false, error: '备份文件结构不正确' };
  const obj = parsed as Partial<BackupData>;
  if (!SUPPORTED_BACKUP_VERSIONS.includes(obj.schemaVersion as 1 | 2 | 3)) {
    return { ok: false, error: `不支持的备份版本：${String(obj.schemaVersion)}（支持 v1 / v2 / v3）` };
  }
  if (!obj.tables || typeof obj.tables !== 'object') return { ok: false, error: '缺少 tables 字段' };
  for (const name of TABLE_NAMES) {
    const rows = (obj.tables as Record<string, unknown>)[name];
    if (!Array.isArray(rows)) return { ok: false, error: `备份缺少数据表：${name}` };
    for (let i = 0; i < rows.length; i += 1) {
      if (!rows[i] || typeof rows[i] !== 'object' || Array.isArray(rows[i])) {
        return { ok: false, error: `数据表 ${name} 第 ${i + 1} 行格式不正确` };
      }
    }
  }
  return { ok: true, data: obj as BackupData };
}

/** 按当前表结构白名单过滤每行字段：兼容 v1 老备份（含已删除列），同时避免非法列名进入 SQL。 */
export function sanitizeBackupRows(
  tables: Record<string, unknown[]>,
): Record<string, Record<string, unknown>[]> {
  const out: Record<string, Record<string, unknown>[]> = {};
  for (const name of TABLE_NAMES) {
    const allowed = new Set(TABLE_COLUMNS[name]);
    out[name] = (tables[name] ?? []).map((row) => {
      const source = row as Record<string, unknown>;
      const clean: Record<string, unknown> = {};
      for (const key of Object.keys(source)) {
        if (allowed.has(key)) clean[key] = source[key];
      }
      return clean;
    });
  }
  return out;
}

/** 备份摘要：用于导入前确认内容，避免误选其它 JSON 文件。 */
export function describeBackup(data: BackupData): string {
  const total = TABLE_NAMES.reduce((sum, name) => sum + (data.tables[name]?.length ?? 0), 0);
  const when = data.exportedAt ? new Date(data.exportedAt).toLocaleString('zh-CN') : '未知时间';
  return `v${data.schemaVersion} · 导出于 ${when} · 共 ${total} 条记录`;
}
