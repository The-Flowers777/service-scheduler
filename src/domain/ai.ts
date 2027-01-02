import { parseQuickText, type ParsedAppointment } from './parser.ts';

/**
 * 云端 AI 代理协议（v1.3）。
 * 设计原则：
 * 1) 客户端不保存任何讯飞/百度/智谱密钥，只保存用户自建代理的地址与访问口令；
 * 2) 所有请求体最小化：仅发送待处理的一句话（或短录音），不发送客户档案、病史、金额；
 * 3) 日期时间解析始终由本地 parseQuickText 归一化，LLM 只负责抽取与整理；
 * 4) 任何失败都返回可读错误，由调用方回退到本地规则引擎。
 */

export type AiProxyMode = 'ping' | 'transcribe' | 'fill' | 'note';

export interface AiProxyConfig {
  endpoint: string;
  token: string;
  timeoutMs?: number;
}

export interface AiRequestPayload {
  url: string;
  headers: Record<string, string>;
  body: string;
}

export interface AiNoteResult {
  ok: boolean;
  note?: string;
  /** 拒绝原因（仅用于界面提示，不落库） */
  reason?: 'empty' | 'too_long' | 'medical_advice';
}

export const NOTE_DISCLAIMER = '以上仅为服务记录整理，不构成医疗诊断或治疗建议。';
export const NOTE_MAX_LEN = 300;
export const AI_TIMEOUT_MS = 20_000;

/** 备注整理只做记录归纳；出现诊断/处方/用药剂量类表述直接拒绝采用。 */
const MEDICAL_ADVICE_RE = /(诊断|确诊|治疗方案|治疗建议|用药方案|处方|剂量|\d+\s*(?:mg|毫克|ml|毫升)|停药|换药方案|能治好|可以治愈|建议.{0,6}(?:治疗|用药|输液|服药|吃药|服用|注射|口服|就医)|可能是.{0,10}(?:肺炎|感冒|高血压|糖尿病|感染|炎|病))/i;
const CONTROL_CHARS_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

export function isAiEndpointValid(endpoint: string): boolean {
  const value = (endpoint ?? '').trim();
  if (!value) return false;
  if (!/^https?:\/\//i.test(value)) return false;
  if (/^http:\/\//i.test(value)) {
    // 明文 HTTP 仅允许本机调试地址
    if (!/^http:\/\/(localhost|127\.0\.0\.1|10\.0\.2\.2)(:|\/|$)/i.test(value)) return false;
  }
  return value.length <= 300;
}

export function aiConfigReady(config: { aiFillEnabled?: boolean; aiEndpoint?: string }): boolean {
  return Boolean(config.aiFillEnabled) && isAiEndpointValid(config.aiEndpoint ?? '');
}

/** 构造统一代理请求；token 为空时不附带 Authorization 头。 */
export function buildAiRequest(config: AiProxyConfig, mode: AiProxyMode, payload: Record<string, unknown>): AiRequestPayload | null {
  const endpoint = (config.endpoint ?? '').trim();
  if (!isAiEndpointValid(endpoint)) return null;
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const token = (config.token ?? '').trim();
  if (token) headers.Authorization = `Bearer ${token}`;
  return {
    url: endpoint,
    headers,
    body: JSON.stringify({ mode, ...payload }),
  };
}

/** 解析响应文本；非 JSON 或缺少必要字段时抛出可识别错误。 */
export function parseAiJson(rawText: string): Record<string, unknown> {
  const text = (rawText ?? '').trim();
  if (!text) throw new Error('AI_EMPTY_RESPONSE');
  try {
    const parsed: unknown = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('AI_BAD_SCHEMA');
    return parsed as Record<string, unknown>;
  } catch (error) {
    if (error instanceof Error && error.message === 'AI_BAD_SCHEMA') throw error;
    throw new Error('AI_BAD_JSON');
  }
}

function cleanText(value: unknown, maxLen: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const cleaned = value.replace(CONTROL_CHARS_RE, '').trim();
  if (!cleaned) return undefined;
  return cleaned.slice(0, maxLen);
}

function cleanPhone(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const digits = value.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 13) return undefined;
  return digits.slice(-11);
}

/**
 * 将 LLM 抽槽结果归一化为 ParsedAppointment。
 * dateLabel / timeLabel 交给本地规则引擎解析，避免模型自行编造时间戳。
 */
export function normalizeAiFill(raw: Record<string, unknown>, now: number = Date.now()): { parsed: ParsedAppointment; fields: number } {
  const name = cleanText(raw.name, 20);
  const phone = cleanPhone(raw.phone);
  const address = cleanText(raw.address, 100);
  const serviceHint = cleanText(raw.service_hint, 20);
  const dateLabel = cleanText(raw.date_label, 20) ?? '';
  const timeLabel = cleanText(raw.time_label, 20) ?? '';
  const note = cleanText(raw.note, 120);

  let startAt: number | undefined;
  if (dateLabel || timeLabel) {
    const combined = parseQuickText(`${dateLabel} ${timeLabel}`, now);
    startAt = combined.startAt;
  }
  const parsed: ParsedAppointment = { raw: `${dateLabel} ${timeLabel}`.trim() };
  if (name) parsed.name = name;
  if (phone) parsed.phone = phone;
  if (address) parsed.address = address;
  if (startAt) parsed.startAt = startAt;
  if (serviceHint) parsed.serviceHint = serviceHint;
  if (note && !MEDICAL_ADVICE_RE.test(note)) parsed.note = note;
  const planDays = Number(raw.plan_days);
  if (Number.isFinite(planDays) && planDays >= 2 && planDays <= 14) {
    parsed.planDays = Math.round(planDays);
  }

  const fields = [name, phone, address, startAt ? 't' : '', serviceHint, parsed.note].filter(Boolean).length;
  return { parsed, fields };
}

/** 备注整理结果安全过滤：长度上限、禁止诊疗建议、附加固定免责声明。 */
export function sanitizeAiNote(text: unknown): AiNoteResult {
  const cleaned = typeof text === 'string' ? text.replace(CONTROL_CHARS_RE, '').trim() : '';
  if (!cleaned) return { ok: false, reason: 'empty' };
  if (cleaned.length > NOTE_MAX_LEN * 2) return { ok: false, reason: 'too_long' };
  if (MEDICAL_ADVICE_RE.test(cleaned)) return { ok: false, reason: 'medical_advice' };
  const body = cleaned.slice(0, NOTE_MAX_LEN);
  return { ok: true, note: `${body}（${NOTE_DISCLAIMER}）` };
}

/** 基础编码：Uint8Array → base64（不依赖 Buffer / atob，便于单测与 Hermes）。 */
export function bytesToBase64(bytes: Uint8Array): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
    out += alphabet[b0 >> 2];
    out += alphabet[((b0 & 3) << 4) | (b1 >> 4)];
    out += i + 1 < bytes.length ? alphabet[((b1 & 15) << 2) | (b2 >> 6)] : '=';
    out += i + 2 < bytes.length ? alphabet[b2 & 63] : '=';
  }
  return out;
}

/** 备注整理失败原因 → 面向用户的提示文案。 */
export function noteRejectText(reason: AiNoteResult['reason']): string {
  if (reason === 'medical_advice') return '口述包含诊疗性表述，系统只整理事实记录；医疗处置请以医生医嘱为准并手动填写';
  if (reason === 'too_long') return '口述过长，请精简后再整理';
  return '没有可整理的内容';
}

/** 错误码 → 面向用户的提示；mode='asr' 时不误报「已改用本地规则填充」。 */
export function aiErrorText(error: unknown, mode: 'fill' | 'asr' = 'fill'): string {
  const code = error instanceof Error ? error.message : '';
  if (code === 'AI_BAD_CONFIG') return '服务地址无效，请以 https:// 开头';
  if (code === 'AI_TIMEOUT') return mode === 'asr' ? '语音转写超时，请重试或改为手输一句话' : '云端响应超时，已改用本地规则填充';
  if (code === 'AI_BAD_JSON' || code === 'AI_BAD_SCHEMA') return mode === 'asr' ? '云端返回格式异常，请重试或改为手输一句话' : '云端返回格式异常，已改用本地规则填充';
  if (code === 'ASR_FAILED') return '语音识别失败，请重说或手动输入';
  if (code === 'ASR_NOT_CONFIGURED') return '语音识别未配置：请在云端代理环境变量添加 BAIDU_API_KEY（或 BAIDU_AK/SK）';
  if (code === 'LLM_NOT_CONFIGURED') return `文本整理未配置：请在云端代理环境变量添加 LLM_API_KEY${mode === 'fill' ? '，已改用本地规则填充' : ''}`;
  if (code === 'ASR_TOKEN_FAILED') return '百度语音鉴权失败：请检查 BAIDU_API_KEY 与短语音识别权限';
  if (code === 'AI_UPSTREAM') return '云端模型调用失败，请检查智谱 API Key 与模型名，已改用本地规则填充';
  if (code === 'AI_EMPTY_RESPONSE') return mode === 'asr' ? '云端未返回识别内容，请重试' : '云端未返回内容，已改用本地规则填充';
  if (code === 'AI_NETWORK') return mode === 'asr' ? '无法连接云端服务，请检查网络或改为手输' : '无法连接云端服务，已改用本地规则填充';
  if (code === 'AI_UNAUTHORIZED') return '云端访问口令无效，请在设置中检查';
  if (code === 'AI_HTTP_504') return '云端响应超时，请检查函数超时是否设为 30 秒，已改用本地规则填充';
  if (code === 'BODY_TOO_LARGE' || code === 'AI_HTTP_413') return '音频或内容过大，请缩短录音时长';
  if (code === 'AI_HTTP_503') return '云端服务未配置或暂不可用，已改用本地规则填充';
  if (code === 'AI_HTTP_502') return '云端上游服务异常，已改用本地规则填充';
  const http = /^AI_HTTP_(\d+)$/.exec(code);
  if (http) return `云端暂时不可用（HTTP ${http[1]}），已改用本地规则填充`;
  return mode === 'asr' ? '语音转写失败，请重试或改为手输一句话' : '云端暂时不可用，已改用本地规则填充';
}
