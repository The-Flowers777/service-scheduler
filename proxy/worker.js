/**
 * ServiceScheduler 云端 AI 代理 —— 腾讯云云函数 SCF（Web 函数 / Node.js 20）版。
 *
 * 作用：把 App 端的最小化请求转发给 ASR 与免费/低价 LLM，厂商密钥只保存在云函数环境变量中，
 * 绝不进入 APK。未配置 LLM 时仅提供语音转文字；未配置 ASR 时仅提供文本智能填充。
 *
 * 部署（国内直连，Cloudflare 不可达时推荐）：
 *   1. 腾讯云控制台 https://console.cloud.tencent.com/scf → 函数服务 → 新建 →
 *      选「Web 函数」、运行环境 Node.js 20、提交方式「在线编辑」，把本文件全文覆盖粘贴到默认入口 app.js
 *      （以 scf_bootstrap 指向的启动文件为准；本文件自带 9000 端口 HTTP Server，无需胶水文件）；
 *   2. 函数配置 → 环境变量，添加：
 *        AI_TOKEN      （必填，自定义随机口令，App 设置页填写同一个）
 *        LLM_API_KEY   （智谱开放平台「模型标准 API」Key；免费模型 GLM-4-Flash）
 *        LLM_BASE_URL  （可选，默认 https://open.bigmodel.cn/api/paas/v4/chat/completions）
 *        LLM_MODEL     （可选，默认 glm-4-flash）
 *        BAIDU_API_KEY （可选，百度智能云短语音识别 API Key，bce-v3/ 开头）
 *        BAIDU_AK / BAIDU_SK（可选，老版鉴权，二选一）
 *   3. 将函数「超时时间」设为 30 秒（默认 3 秒不足以等待智谱/百度响应）；
 *   4. 保存后在「HTTP 访问服务」获取形如 https://xxx.app.tencentyun.com/... 的访问地址，
 *      把它和 AI_TOKEN 填入 App 设置页「云端 AI」。
 *
 * 隐私：本函数不落盘、不打印请求体；仅向所配置的厂商转发当次请求。
 * 兼容性：核心 handleRequest 使用标准 Fetch API，与 proxy/worker.cloudflare.js 完全等价。
 */

const http = require('node:http');

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
};

const DEFAULT_LLM_URL = 'https://open.bigmodel.cn/api/paas/v4/chat/completions';
const DEFAULT_LLM_MODEL = 'glm-4-flash';
const BAIDU_ASR_URL = 'https://vop.baidu.com/server_api';
const MAX_TEXT = 1000;
const MAX_AUDIO_B64 = 2_000_000;
const MAX_BODY_BYTES = 3_000_000;

let baiduTokenCache = { token: '', expiresAt: 0 };

function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: CORS });
}

function fail(error, status = 400, detail = '') {
  return json({ error, detail }, status);
}

function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
    diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  }
  return diff === 0;
}

async function llmChat(env, messages) {
  const apiKey = env.LLM_API_KEY;
  if (!apiKey) throw new Error('LLM_NOT_CONFIGURED');
  const res = await fetch(env.LLM_BASE_URL || DEFAULT_LLM_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model: env.LLM_MODEL || DEFAULT_LLM_MODEL,
      messages,
      temperature: 0.1,
      max_tokens: 400,
      response_format: { type: 'json_object' },
    }),
  });
  if (!res.ok) throw new Error('LLM_HTTP_' + res.status);
  const data = await res.json();
  const content = data?.choices?.[0]?.message?.content;
  if (typeof content !== 'string' || !content.trim()) throw new Error('LLM_EMPTY');
  try {
    return JSON.parse(content);
  } catch {
    throw new Error('LLM_BAD_JSON');
  }
}

function base64ByteLength(b64) {
  const clean = b64.replace(/\s/g, '');
  if (!clean) return 0;
  const padding = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0;
  return Math.floor((clean.length * 3) / 4) - padding;
}

async function getBaiduToken(env) {
  if (env.BAIDU_API_KEY) return env.BAIDU_API_KEY;
  if (!env.BAIDU_AK || !env.BAIDU_SK) throw new Error('ASR_NOT_CONFIGURED');
  if (baiduTokenCache.token && baiduTokenCache.expiresAt > Date.now()) return baiduTokenCache.token;
  const url = `https://aip.baidubce.com/oauth/2.0/token?grant_type=client_credentials&client_id=${encodeURIComponent(env.BAIDU_AK)}&client_secret=${encodeURIComponent(env.BAIDU_SK)}`;
  const res = await fetch(url, { method: 'POST' });
  if (!res.ok) throw new Error('ASR_TOKEN_FAILED');
  const data = await res.json();
  if (!data.access_token) throw new Error('ASR_TOKEN_FAILED');
  baiduTokenCache = { token: data.access_token, expiresAt: Date.now() + 25 * 86_400_000 };
  return data.access_token;
}

async function transcribe(env, body) {
  const audio = typeof body.audio_base64 === 'string' ? body.audio_base64 : '';
  if (!audio || audio.length > MAX_AUDIO_B64) throw new Error('ASR_BAD_AUDIO');
  const format = ['m4a', 'wav', 'pcm', 'amr'].includes(body.format) ? body.format : 'm4a';
  const byteLen = base64ByteLength(audio);
  if (byteLen < 5) throw new Error('ASR_BAD_AUDIO');

  const credential = await getBaiduToken(env);
  const headers = { 'Content-Type': 'application/json' };
  const payload = {
    format,
    rate: 16000,
    dev_pid: 1537,
    channel: 1,
    cuid: 'service-scheduler-app',
    len: byteLen,
    speech: audio,
  };
  if (credential.startsWith('bce-v3/')) headers.Authorization = `Bearer ${credential}`;
  else payload.token = credential;

  const res = await fetch(BAIDU_ASR_URL, { method: 'POST', headers, body: JSON.stringify(payload) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.err_no !== 0 || !Array.isArray(data.result) || !data.result[0]) {
    return fail('ASR_FAILED', 502, String(data.err_msg || res.status));
  }
  return json({ text: String(data.result[0]).trim(), engine: 'baidu' });
}

const FILL_SYSTEM = `你是预约记录抽取器，只做信息抽取，不做任何医疗判断或建议。
从用户口述中抽取预约字段，输出严格 JSON：
{"name":"","phone":"","date_label":"","time_label":"","address":"","service_hint":"","plan_days":0,"note":""}
规则：
1) 只输出用户明确说出的信息；没有的字段输出空字符串（plan_days 输出 0），不要猜测、不要编造。
2) date_label 保留中文原词，例如「今天」「明天」「后天」「下周三」「12月28日」；用户未说日期则为空。
3) time_label 保留中文原词，例如「上午九点」「下午三点半」；用户未说时间则为空。
4) service_hint 仅取服务名称（如 输液、换药、护理），不要包含病情描述。
5) note 仅记录物品、时长、门禁等事务性信息（不超过 60 字），禁止写诊断、用药、剂量或治疗建议。
6) phone 仅保留数字。`;

const NOTE_SYSTEM = `你是服务记录整理助手，只把口述整理成简洁、客观的服务备注。
输出严格 JSON：{"note":"..."}
要求：
1) 不超过 120 字，使用「已记录：」开头，保留事实（时间、物品、注意事项、家属交代）。
2) 严禁输出任何诊断、治疗方案、用药名称、剂量、疗程或疗效判断；涉及医疗处置只写「相关医疗事项请遵医嘱」。
3) 不添加口述中没有的信息。`;

async function fill(env, body) {
  const text = typeof body.text === 'string' ? body.text.trim().slice(0, MAX_TEXT) : '';
  if (!text) return fail('AI_EMPTY_RESPONSE', 400);
  const weekdays = ['日', '一', '二', '三', '四', '五', '六'];
  const weekday = weekdays[Number(body.weekday) || 0] ?? '日';
  const result = await llmChat(env, [
    { role: 'system', content: FILL_SYSTEM },
    { role: 'user', content: `今天是 ${body.today_iso || ''}（星期${weekday}）。口述：${text}` },
  ]);
  return json({ ...result, engine: 'llm' });
}

async function note(env, body) {
  const text = typeof body.text === 'string' ? body.text.trim().slice(0, 600) : '';
  if (!text) return fail('AI_EMPTY_RESPONSE', 400);
  const result = await llmChat(env, [
    { role: 'system', content: NOTE_SYSTEM },
    { role: 'user', content: text },
  ]);
  return json({ note: typeof result.note === 'string' ? result.note : '', engine: 'llm' });
}

/**
 * 标准 Fetch API 入口：与 Cloudflare Worker 版完全一致。
 * @param {Request} request
 * @param {Record<string, string | undefined>} env
 * @returns {Promise<Response>}
 */
async function handleRequest(request, env) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (request.method !== 'POST') return fail('METHOD_NOT_ALLOWED', 405);

  if (!env.AI_TOKEN) return fail('SERVER_NOT_CONFIGURED', 500);
  const auth = request.headers.get('Authorization') || '';
  const supplied = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (!safeEqual(supplied, env.AI_TOKEN)) return fail('UNAUTHORIZED', 401);

  let body;
  try {
    body = await request.json();
  } catch {
    return fail('BAD_JSON', 400);
  }
  const mode = body?.mode;
  try {
    if (mode === 'ping') {
      return json({ ok: true, llm: Boolean(env.LLM_API_KEY), asr: Boolean(env.BAIDU_API_KEY || (env.BAIDU_AK && env.BAIDU_SK)) });
    }
    if (mode === 'transcribe') return await transcribe(env, body);
    if (mode === 'fill') return await fill(env, body);
    if (mode === 'note') return await note(env, body);
    return fail('UNKNOWN_MODE', 400);
  } catch (error) {
    const code = error instanceof Error ? error.message : 'INTERNAL';
    if (code === 'LLM_NOT_CONFIGURED' || code === 'ASR_NOT_CONFIGURED') return fail(code, 503);
    if (code === 'LLM_BAD_JSON' || code === 'LLM_EMPTY') return fail('AI_BAD_SCHEMA', 502);
    if (code.startsWith('ASR_')) return fail(code === 'ASR_BAD_AUDIO' ? 'ASR_FAILED' : code, 502);
    return fail('AI_UPSTREAM', 502);
  }
}

// 腾讯云 SCF Web 函数固定监听 0.0.0.0:9000；PORT 仅用于本地开发与自动化测试覆盖。
const PORT = Number(process.env.PORT) || 9000;

const server = http.createServer(async (req, res) => {
  try {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        res.writeHead(413, CORS);
        res.end(JSON.stringify({ error: 'BODY_TOO_LARGE', detail: '' }));
        return;
      }
      chunks.push(chunk);
    }
    const body = Buffer.concat(chunks);
    const headers = {};
    for (const [key, value] of Object.entries(req.headers)) {
      if (typeof value === 'string') headers[key] = value;
      else if (Array.isArray(value)) headers[key] = value.join(', ');
    }
    const init = { method: req.method, headers };
    if (req.method !== 'GET' && req.method !== 'HEAD' && body.length > 0) init.body = body;
    const response = await handleRequest(new Request(`http://127.0.0.1:${PORT}${req.url || '/'}`, init), process.env);
    const outHeaders = {};
    response.headers.forEach((value, key) => {
      if (response.status !== 204) outHeaders[key] = value;
      else if (key.toLowerCase().startsWith('access-control-')) outHeaders[key] = value;
    });
    res.writeHead(response.status, outHeaders);
    if (response.status === 204 || response.status === 304) {
      res.end();
      return;
    }
    res.end(Buffer.from(await response.arrayBuffer()));
  } catch {
    res.writeHead(500, CORS);
    res.end(JSON.stringify({ error: 'INTERNAL', detail: '' }));
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[service-scheduler-ai] Web function listening on 0.0.0.0:${PORT}`);
});

module.exports = { handleRequest, server };
