# 云端 AI 代理（可选，v1.3.0 起）

App 本体不内置任何厂商密钥。启用「语音转文字 / 云端智能填充 / 备注整理」需要你部署这份代理，然后在 App「设置 → 云端 AI（可选）」填入：

- **代理服务地址**：腾讯云 SCF 的 HTTP 访问地址（形如 `https://xxx.app.tencentyun.com/...`）
- **访问口令**：即云函数环境变量 `AI_TOKEN`

> 国内网络下 Cloudflare 全系域名（`dash.cloudflare.com` / `*.workers.dev`）常出现 TLS 握手失败，因此主推**腾讯云 SCF Web 函数**（国内直连）。原 Cloudflare Worker 版备份在 `worker.cloudflare.js`，有跨境网络时仍可直接使用。两份文件的 `ping / transcribe / fill / note` 业务与安全逻辑完全一致，App 端无需任何改动。

## 1. 免费依赖清单（2026-12 核验，个人实名即可）

| 能力 | 推荐 | 免费额度 | 说明 |
|---|---|---|---|
| 语音转文字 ASR | 百度智能云「短语音识别」 | 个人认证 5 万次（首次登录控制台后长期有效） | 支持 m4a/pcm/wav/amr，≤60 秒；App 录音为 16k 单声道 AAC m4a |
| 字段抽取 / 备注整理 LLM | 智谱 GLM-4-Flash | 长期免费 | OpenAI 兼容 `chat/completions`，支持 JSON 输出 |
| 代理托管 | 腾讯云 SCF Web 函数（Node.js 20） | 新用户前 3 个月约 100 万次调用/月 + 40 万 GBs；期满按量，本场景约 ¥0.02/月 | 国内直连、无需服务器、无需域名 |

备选：阿里云函数计算 FC（新用户每月 15 万 CU，3 个月）、Cloudflare Workers（10 万请求/天，需跨境网络）、阿里云百炼 Qwen、讯飞星火 Spark Lite。改 `LLM_BASE_URL` / `LLM_MODEL` / `LLM_API_KEY` 即可切换任意 OpenAI 兼容端点。

## 2. 部署步骤：腾讯云 SCF Web 函数（约 8 分钟）

### 前置：拿厂商密钥

1. **百度智能云**：注册并个人实名 → [语音技术控制台](https://console.bce.baidu.com/ai-engine/speech/overview/index)（5–10 分钟内自动发放免费额度）→ 创建应用，勾选「短语音识别（中文普通话）」→ 记录 **`bce-v3/` 开头的 API Key**。
2. **智谱开放平台**：注册并个人实名 → [API Keys](https://bigmodel.cn/usercenter/proj-mgmt/apikeys) → 创建 **「模型标准 API」的 Key**（不要建 Coding Plan 的 Key，两者不通用），整串复制 `id.secret`。

### 创建云函数

3. 打开 https://console.cloud.tencent.com/scf → **函数服务 → 新建**：
   - 创建方式：**自定义创建**
   - 函数类型：**Web 函数**（⚠️ 不要选「事件函数」，入口协议不同）
   - 运行环境：**Node.js 20**
   - 提交方法：**在线编辑**（或打包 ZIP 上传）
   - 把本目录 `worker.js` **全文覆盖粘贴**进默认入口文件 `app.js`（腾讯云 Node.js Web 函数的启动脚本 `scf_bootstrap` 默认执行 `node app.js`；若你的模板入口名不同，以 `scf_bootstrap` 指向的文件为准）。本文件自带 `server.listen(9000, '0.0.0.0')`，无需任何胶水文件；函数名称如 `service-scheduler-ai`，地域选离你最近的内地地域（如上海/广州）
4. **函数配置 → 环境变量 → 添加**：

   | 变量名 | 必填 | 值 |
   |---|---|---|
   | `AI_TOKEN` | 是 | 自定 32 位随机口令（App 设置页填同一个） |
   | `LLM_API_KEY` | 启用文本功能时必填 | 智谱「模型标准 API」Key |
   | `LLM_BASE_URL` | 否 | 默认 `https://open.bigmodel.cn/api/paas/v4/chat/completions` |
   | `LLM_MODEL` | 否 | 默认 `glm-4-flash`；若报 404 可改 `glm-4-flash-250414` |
   | `BAIDU_API_KEY` | 启用语音时必填 | 百度语音 API Key（`bce-v3/...`） |
   | `BAIDU_AK` / `BAIDU_SK` | 二选一 | 老版鉴权用；同时配置则优先 `BAIDU_API_KEY` |

5. **函数配置 → 超时时间**：改为 **30 秒**（默认 3 秒不足以等待智谱/百度响应）；内存 128MB 即可。
6. **保存**后进入函数详情页 → 左侧「**函数 URL**」（旧称「HTTP 访问服务」；API 网关触发器已于 2025-06-30 下线）→ **新建函数 URL**：
   - 网络访问：勾选**公网访问**
   - 授权类型：选 **开放（匿名访问）** ⚠️ 不要选 CAM 鉴权，否则 App 直接 POST 会被腾讯云签名校验拦截；我们已用 `AI_TOKEN` Bearer 自行鉴权
   - CORS / 参数兼容：不用开启
   - 确定后复制生成的 URL，即 App 的「代理服务地址」。
7. 回到 App：**设置 → 云端 AI（可选）** → 打开总开关及所需子开关 → 填代理地址与 `AI_TOKEN` → **测试连接**。
   - 「文本整理可用 · 语音识别可用」表示两条链路就绪。
   - 未配置 LLM 或 ASR 时对应项显示「未配置」，App 会自动退回本机规则引擎。

> 费用兜底：在腾讯云「费用中心 → 预算管理」设置 1 元/月告警；开通时不要勾选自动购买资源包。本场景月调用通常不足千次，即使过了免费期费用也在几分之一元级别。

### 备选：Cloudflare Workers

若网络可正常访问 `dash.cloudflare.com`，把 `worker.cloudflare.js` 全文粘贴到 Create Worker 编辑器，按第 4 步同样的变量名在 `Settings → Variables and Secrets` 添加（选 **Secret** 类型并点 **Deploy**），地址为 `https://xxx.workers.dev`。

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
- 函数不落盘、不打印请求体；对上游仅转发当次请求；请求体上限 3MB，防滥用。
- 字段归一化在手机本地完成（`src/domain/ai.ts`）：LLM 只给中文日期/时间原词，由本地规则解析日期时间，避免模型编造时间戳。
- 「备注整理」只归纳事实，命中诊断/用药/剂量等诊疗性表述会被客户端与代理双重拦截，并附「不构成医疗诊断或治疗建议」声明。
- 免费层条款可能将输入用于模型改进；如客户信息敏感，可在设置页关闭云端开关，完全使用离线规则解析。

## 5. 本地自测

```bash
# 语法检查
node --check proxy/worker.js
node --input-type=module --check < proxy/worker.cloudflare.js

# 本地启动（默认 9000，可用 PORT 覆盖）
AI_TOKEN=dev-token PORT=9100 node proxy/worker.js

# 另开终端做连通性测试
curl -s -X POST "http://127.0.0.1:9100" \
  -H "Authorization: Bearer dev-token" -H "Content-Type: application/json" \
  -d '{"mode":"ping"}'
# 期望 {"ok":true,"llm":false,"asr":false}（未填厂商 Key 时）

# 部署后替换成真实地址与口令
curl -s -X POST "https://<你的SCF地址>" \
  -H "Authorization: Bearer <AI_TOKEN>" -H "Content-Type: application/json" \
  -d '{"mode":"ping"}'
# 期望 {"ok":true,"llm":true,"asr":true}
```
