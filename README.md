# 上门预约 · Service Scheduler

面向私人上门服务人员的预约管理 App：客户管理、月历排期、套餐分次上门、计费统计、本地备份。单人单机使用，数据全部保存在设备本地。

## 技术栈

| 项 | 版本 / 方案 |
|---|---|
| 框架 | Expo SDK 58.1.x · React Native 0.88.2 · React 19.3 |
| 语言 | TypeScript（strict） |
| 导航 | Expo Router（4 Tab + 详情/表单页） |
| 存储 | expo-sqlite（5 张表 + 版本迁移 + 事务）；偏好存 expo-sqlite/kv-store |
| 可选云端 AI | expo-audio 录音（≤60s）；自建代理转发百度 ASR + 智谱 GLM-4-Flash；未配置时纯本地规则 |
| 主题 | 自研 design system v1.4：深蓝×青瓷×琥珀双主题 + 渐变头图 + 4 档字号 |
| 图标 / 渐变 | @expo/vector-icons（Ionicons）、expo-linear-gradient |
| 构建 | GitHub Actions（Linux 云端免费自动构建已签名 APK）+ EAS Build |

最低 Android 7.0（API 24），targetSdk 37。

## 快速开始

```bash
# 1. 安装依赖
npm install

# 2. 开发调试（Expo Go 或 development build）
npm start

# 3. 本地 Android 原生构建
npx expo run:android

# 4. 运行测试
npm test

# 5. 类型检查
npx tsc --noEmit
```

> 提示：SQLite 迁移与文件导出建议在 development build 中调试；Expo Go 对原生模块的增量能力有限。

## 目录结构

```
app/                    # Expo Router 路由（页面）
  (tabs)/               # 4 个主 Tab：today / customers / stats / settings
  appointment/          # 记预约、修改预约、预约详情
  customer/             # 新建客户、客户详情
  visit/                # 服务记录
  backup/               # 导入导出
  _layout.tsx           # 根布局：SQLiteProvider + 主题导航 + 状态栏
src/
  db/                   # 表结构、迁移、seed、数据库初始化
  dao/                  # 数据访问层（事务化写操作）
  domain/               # 领域逻辑：收费状态机、排期生成、智能填充、统计、备份
  components/           # UI 组件（主题化 Screen/Card/Chip 等、月历）
  hooks/                # useAppTheme（主题 + 字号）、useVoiceRecorder
  services/             # aiClient（云端 AI 代理客户端）
  store/                # zustand：偏好设置（持久化）
  theme.ts              # 双主题色板 + 字号档位（纯数据）
  utils/                # 日期、金额（整数分）、ID
proxy/                  # 云端 AI 代理源码 + 部署说明（腾讯云 SCF Web 函数为主，Cloudflare 版备份；密钥只放这里）
tests/                  # Node 原生测试（96 用例）
assets/images/          # App 图标与自适应图标（PNG）
```

> 图标的 SVG 设计源文件位于工作区根目录 `design/`（icon-v2 / adaptive-*-v2），未纳入本仓库；如需改图标可从 SVG 重新渲染到 `assets/images/`。

## 核心业务规则

1. **收费三态**：`not_due`（未到期，服务未全部完成）→ `due`（全部完成，应收）→ `paid`（已收）。状态由服务完成度自动驱动，中间阶段不收费、不计欠款。
2. **单次 / 多天多次**：单次生成 1 条服务记录；多天多次按天生成 N 条，每条可单独完成/跳过/改期。全部处理完才触发应收。
3. **金额**：一律以「分」整数存储，展示时除以 100，避免浮点误差。预约保存下单时的价格快照，改价不影响历史。
4. **排序**：预约按开始时间；客户按姓名（无路线序号字段）。
   - **修改 / 删除联动**：多次多天预约删除时二次确认「仅删本次」或「删除整笔」，删除后自动重排次数并推导收费状态；已收款禁止删除，且只允许改联系信息与备注。
5. **撞单校验**：新建/修改预约在事务内检查待服务上门时段 ±30 分钟内的已有上门，默认严格拦截，设置中可切「仅提醒」；历史已完成/跳过与已取消预约不参与。
6. **备份**：JSON 全量导出后调系统分享，恢复支持选文件并自动过滤未知列；导入前自动再存一份当前数据快照；数据只在本地，卸载即丢失，请定期导出。
7. **软删除与回收站**：删除的预约进入 7 天回收站，可一键恢复或彻底清除；所有查询与统计均过滤 `deleted_at`，已收款预约禁止删除。
8. **本地提醒**：按排期在上门当天 08:00 与上门前 1 小时发出本地通知，无需联网；权限被拒时静默关闭，不影响记预约。
9. **统计口径**：按预约首次上门日归属区间与月份（多天多次跨月不拆分到各上门月）；应收只计已全部完成待收款，服务中金额不计欠款。

## 设置页说明（外观 / 服务类型 / 云端 AI / 预约防冲突 / 上门提醒 / 数据备份导出 / 关于 App）

- **服务类型与价格**：默认仅「输液 / 换药」两项，默认价 15 元；可自行新增、改名、改价、停用。
- **主题模式**：浅色 / 深色 / 跟随系统，即时生效，全 App 元素一致。
- **字体大小**：小 / 标准 / 大 / 特大，即时生效。
- **云端 AI（可选，默认关闭）**：开启后才启用语音记预约、云端智能填充与「备注整理」。需要先部署 `proxy/worker.js` 并填入代理地址与访问口令；任何失败自动退回本地规则引擎。详见 `proxy/README.md`。

## 验证

```bash
npm test            # 96/96 通过
npx tsc --noEmit    # 零错误
npx expo-doctor     # 20/20
npx expo export --platform android   # 打包成功
```

## dev / prod 建议

- **dev**：优先 development build；修改迁移脚本后需清除 App 数据或升级 `PRAGMA user_version` 验证迁移路径。
- **prod**：EAS Build 产出 AAB 上架；APK（preview profile）供内部直接安装测试。签名密钥由 EAS 云端托管，首次构建自动生成，请妥善保管以防无法升级。

## 免责声明

本工具仅用于排班、服务记录与费用管理，不提供任何诊疗建议。请在合法执业范围内使用。
