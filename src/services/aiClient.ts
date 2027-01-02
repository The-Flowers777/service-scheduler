import {
  AI_TIMEOUT_MS,
  buildAiRequest,
  normalizeAiFill,
  parseAiJson,
  sanitizeAiNote,
  type AiNoteResult,
  type AiProxyMode,
} from '../domain/ai.ts';
import type { ParsedAppointment } from '../domain/parser.ts';

/** 运行时 AI 代理客户端：仅与用户自建代理通信，不持有任何厂商密钥。 */
export interface AiCallConfig {
  endpoint: string;
  token: string;
  timeoutMs?: number;
}

async function postAi(config: AiCallConfig, mode: AiProxyMode, payload: Record<string, unknown>): Promise<Record<string, unknown>> {
  const req = buildAiRequest({ ...config, timeoutMs: config.timeoutMs ?? AI_TIMEOUT_MS }, mode, payload);
  if (!req) throw new Error('AI_BAD_CONFIG');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.timeoutMs ?? AI_TIMEOUT_MS);
  try {
    const res = await fetch(req.url, { method: 'POST', headers: req.headers, body: req.body, signal: controller.signal });
    const text = await res.text();
    if (res.status === 401 || res.status === 403) throw new Error('AI_UNAUTHORIZED');
    if (!res.ok) {
      let code = '';
      try {
        const parsed = JSON.parse(text) as { error?: unknown };
        code = typeof parsed?.error === 'string' ? parsed.error : '';
      } catch {
        code = '';
      }
      const forwardable = new Set([
        'ASR_FAILED', 'ASR_NOT_CONFIGURED', 'ASR_TOKEN_FAILED',
        'LLM_NOT_CONFIGURED', 'AI_UPSTREAM', 'AI_BAD_SCHEMA',
        'AI_EMPTY_RESPONSE', 'BODY_TOO_LARGE',
      ]);
      if (forwardable.has(code)) throw new Error(code);
      throw new Error(`AI_HTTP_${res.status}`);
    }
    return parseAiJson(text);
  } catch (error) {
    if (error instanceof Error) {
      if (error.name === 'AbortError') throw new Error('AI_TIMEOUT');
      if (/^(AI_|ASR_)/.test(error.message)) throw error;
    }
    throw new Error('AI_NETWORK');
  } finally {
    clearTimeout(timer);
  }
}

/** 测试连接：返回 LLM 与 ASR 是否已在代理端配置。 */
export async function pingAi(config: AiCallConfig): Promise<{ ok: boolean; llm: boolean; asr: boolean }> {
  const data = await postAi(config, 'ping', {});
  return { ok: data.ok === true, llm: data.llm === true, asr: data.asr === true };
}

/** 语音转文字：上传 ≤60 秒短音频，返回代理端 ASR 识别文本。 */
export async function transcribeAudio(config: AiCallConfig, audioBase64: string, format: 'm4a' | 'wav' | 'pcm' = 'm4a'): Promise<string> {
  const data = await postAi(config, 'transcribe', { audio_base64: audioBase64, format });
  const text = typeof data.text === 'string' ? data.text.trim() : '';
  if (!text) throw new Error('ASR_FAILED');
  return text.slice(0, 500);
}

/** 智能填充：文本交给 LLM 抽槽，日期时间由本地规则归一化；模型不可用时抛错由调用方回退。 */
export async function aiFill(config: AiCallConfig, text: string, now: number = Date.now()): Promise<{ parsed: ParsedAppointment; fields: number }> {
  const today = new Date(now);
  const base = {
    text: text.slice(0, 500),
    today_iso: `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`,
    weekday: today.getDay(),
  };
  const data = await postAi(config, 'fill', base);
  return normalizeAiFill(data, now);
}

/** 备注整理：只做记录规范化，拒绝诊疗建议类输出。 */
export async function aiNote(config: AiCallConfig, text: string): Promise<AiNoteResult> {
  const data = await postAi(config, 'note', { text: text.slice(0, 600) });
  return sanitizeAiNote(data.note);
}
