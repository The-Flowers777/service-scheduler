# 云端 AI 代理（可选，v1.3.0）

App 本体不内置任何厂商密钥。启用「语音转文字 / 云端智能填充 / 备注整理」需要你部署这份代理，然后在 App「设置 → 云端 AI（可选）」填入：

- **代理服务地址**：如 `https://service-scheduler-ai.你的子域.workers.dev`
- **访问口令**：即 Worker 环境变量 `AI_TOKEN`

## 1. 免费依赖清单（2026-12 核验，个人实名即可）

| 能力 | 推荐 | 免费额度 | 说明 |
|---|---|---|---|
| 语音转文字 ASR | 百度智能云「短语音识别」 | 个人认证 5 万次（首次登录控制台永久有效） | 支持 m4a/pcm/wav/amr，≤60 秒；App 录音为 16k 单声道 AAC m4a |
| 字段抽取 / 备注整理 LLM | 智谱 GLM-4-Flash | 长期免费 | OpenAI 兼容 `chat/completions`，支持 JSON 输出 |
| 代理托管 | Cloudflare Workers | 免费计划 10 万请求/天 | 无需服务器 |

备选：阿里云百炼 Qwen（新用户赠量）、讯飞星火 Spark Lite（永久免费，QPS=2）。改 `LLM_BASE_URL` / `LLM_MODEL` / `LLM_API_KEY` 即可切换任意 OpenAI 兼容端点。

## 2. 部署步骤（约 5 分钟）

1. 注册百度智能云 → 语音技术控制台 → 创建应用（勾选「短语音识别」）→ 领取个人免费额度 → 记录 **API Key**（`bce-v3/` 开头）或 AK/SK。
2. 注册智谱开放平台 → 创建 **API Key**。
3. 打开 https://dash.cloudflare.com → Workers & Pages → Create → Create Worker，把本目录 `worker.js` 全部内容粘贴进去并 Deploy。
4. Worker → Settings → Variables and Secrets 添加：

   | 变量 | 必填 | 值 |
   |---|---|---|
   | `AI_TOKEN` | 是 | 自定一串随机口令（如 32 位字母数字） |
   | `LLM_API_KEY` | 是（启用文本功能） | 智谱 API Key |
   | `LLM_BASE_URL` | 否 | 默认 `https://open.bigmodel.cn/api/paas/v4/chat/completions` |
   | `LLM_MODEL` | 否 | 默认 `glm-4-flash` |
   | `BAIDU_API_KEY` | 是（启用语音） | 百度语音 API Key（`bce-v3/...`） |
   | `BAIDU_AK` / `BAIDU_SK` | 二选一 | 老版鉴权用；同时配置则优先 `BAIDU_API_KEY` |

5. 回到 App：设置 → 云端 AI（可选）→ 展开 → 填「代理服务地址」「访问口令」→ 关闭/开启总开关、语音转文字、备注整理 → **测试连接**。
   - 「文本整理可用 · 语音识别可用」表示两条链路均就绪。
   - 未配置 LLM 或 ASR 时对应项显示「未配置」，App 会自动退回本机规则引擎。

## 3. 协议

`POST {代理地址}`，`Authorization: Bearer {AI_TOKEN}`，`Content-Type: application/json`：

| mode | 请求体 | 响应 |
|---|---|---|
| `ping` | `{}` | `{ ok, llm, asr }` |
| `transcribe` | `{ audio_base64, format }` | `{ text, engine }` |
| `fill` | `{ text, today_iso, weekday }` | `{ name, phone, date_label, time_label, address, service_hint, plan_days, note }` |
| `note` | `{ text }` | `{ note }` |

## 4. 数据与安全边界

- 仅上传：当次口述的一句话 / ≤60 秒短录音；**不上传**客户档案、病史、金额、通讯录。
- Worker 不落盘、不打印请求体；对上游仅转发当次请求。
- 字段归一化在手机本地完成（`src/domain/ai.ts`）：LLM 只给中文日期/时间原词，由本地规则解析日期时间，避免模型编造时间戳。
- 「备注整理」只归纳事实，命中诊断/用药/剂量等诊疗性表述会被客户端与代理双重拦截，并附「不构成医疗诊断或治疗建议」声明。
- 免费层条款可能将输入用于模型改进；如客户信息敏感，可在设置页关闭云端开关，完全使用离线规则解析。

## 5. 本地自测

```bash
# 语法检查
node --input-type=module --check < proxy/worker.js

# 连通性（部署后替换地址与口令）
curl -s -X POST "https://<your-worker>.workers.dev" \
  -H "Authorization: Bearer <AI_TOKEN>" -H "Content-Type: application/json" \
  -d '{"mode":"ping"}'
# 期望 {"ok":true,"llm":true,"asr":true}
```
