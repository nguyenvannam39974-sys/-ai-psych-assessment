# 心尺 · 咨询测评 — 架构与技术规格说明（PROJECT_SPEC V1.5）

## 1. 产品定位

本系统为面向心理咨询师的**本地单机免登录临床辅助测评工作区**，采用单一全栈仓库（Next.js 15 App Router + TypeScript + Tailwind CSS v4 + Prisma/SQLite + Zod + Vitest）构建，覆盖两大核心工作流：

1. **标准化量表施测端**（`src/app/(personal)/`）
   - 提供 27 套公有/免许可标准化心理量表目录检索、咨询室现场单量表即点即测（`/assess/[code]`）、个案 1–5 套组合施测包连续作答（`/assess/packet/[batchCode]`）及结构化评估报告查看与原始逐题数据下载（`/report/[id]`）。
   - 来访者通过施测包作答时自主确认是否将结果共享归入咨询师个案档案，支持随时撤回授权或删除本人测评记录。

2. **心理咨询师专业工作台**（`src/app/counselor/`）
   - 本地单机部署免登录即开即用，支持脱敏来访者建档（`C-YYYY-NNN` 自动编号与身份证/手机号 PII 硬拦截）、4 套临床预设施测包与自选组合发卷（含本地离线二维码）、纵向趋势折线图与初末测变化统计、同量表历次原卷 1..N 逐题对比、咨询师专业同僚视角深度报告、脱敏会谈简记及最小化 CSV / PDF 卷宗导出。

## 2. 目录分工与架构红线

- `src/engine/`：**100% 确定性心理测量计分引擎**（纯 TypeScript，零外部依赖、严禁引入任何 LLM SDK）。负责 27 套量表的正向/反向题换算、分量表汇总、风险负荷分级、效度核查（`INCOMPLETE / TOO_FAST / STRAIGHT_LINING`）与高分核心证据提取。
- `src/lib/ai/`：**受控大模型调用与安全护栏层**。优先采用顶部「模型设置」区配置的独立 OpenAI-Compatible API（持久化于 `AiProviderConfig` 表，支持实时连通性测试与三态切换），未配置独立接口时自动回退 `.env` 中的 `AI_API_KEY`；所有输出必须通过严格 Zod Schema、固定数字事实核对（`verifyDeepReportNumbers`）与六大禁用词护栏（`filterSafety`：严禁医疗诊断、处方用药、依赖诱导、劝阻就医、无常模排名、节食诱导与外貌羞辱）；异常或违规时 100% 自动回退本地确定性深度模板。
- `src/lib/`：数据库单例、个案纵向统计与逐题对比引擎（`counselor-analytics.ts`）、咨询师专业同僚语境适配器（`counselor-report-adapter.ts`）、知情同意访问控制（`access-control.ts`）与原始答卷组装导出服务。
- `tests/`：全链路自动化验收测试。通过 `vitest.config.ts` 与 `tests/setup-test-db.ts` 强制绑定独立测试数据库 `prisma/test.db`，确保与正式数据库 `prisma/dev.db` 100% 物理隔离。

## 3. 核心数据模型（9 张 Prisma 表）

详见 `prisma/schema.prisma`：
1. `User`：本地咨询师与受测者匿名/脱敏主体表。
2. `Batch`：个案施测组合包与口令表。
3. `Assessment`：量表原始作答、确定性计分快照、版本单位溯源与知情同意状态表。
4. `AiReport`：受测者视角与咨询师视角深度报告及安全审阅留痕表。
5. `ClientCase`：脱敏来访者档案表（`INTAKE / ACTIVE / FOLLOW_UP / ARCHIVED`）。
6. `CounselorNote`：脱敏会谈简记表（永不发送外部模型，默认不进入 CSV 与打印）。
7. `ConsentRecord`：知情同意与授权撤回独立存证表。
8. `AuditLog`：关键操作脱敏留痕表（绝不复制原始答卷或简记正文）。
9. `AiProviderConfig`：顶部「模型设置」区外部大模型独立 API 持久化配置表（支持 `CUSTOM_API / ENV_DEFAULT / DISABLED` 三态切换）。
