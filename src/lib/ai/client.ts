import type { EngineEvaluation } from "@/engine";
import { filterSafety } from "./safety-filter";
import { DEEP_PROMPT_VERSION, adaptEvaluationToDeepFacts } from "./deep-adapter";
import { buildDeterministicDeepMockJson } from "./deep-mock";
import {
  buildDeepReportPrompt,
  highRiskDelayHelpPattern,
  isHighRiskFacts,
} from "./deep-prompts";
import {
  CRISIS,
  DeepEngineFactsSchema,
  DeepPersonalReportSchema,
  DeepTeacherReportSchema,
  type DeepCrisisReport,
  type DeepEngineFacts,
  type DeepPersonalReport,
  type DeepTeacherReport,
} from "./deep-report-schema";

export const DEFAULT_AI_BASE_URL = "https://api.deepseek.com";
export const DEFAULT_AI_MODEL = "deepseek-flash";
export const DEEP_MIN_TIMEOUT_MS = 25000;
export const DEFAULT_DEEP_TIMEOUT_MS = 35000;

/**
 * 剥离模型偶发包裹的 Markdown JSON 代码围栏（```json ... ``` / ``` ... ```）
 */
export function stripMarkdownJsonFence(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*\r?\n?([\s\S]*?)\r?\n?```$/i);
  if (fenced && fenced[1] !== undefined) {
    return fenced[1].trim();
  }
  return trimmed;
}

function resolveDisableThinking(explicit?: boolean): boolean {
  if (typeof explicit === "boolean") return explicit;
  const raw =
    process.env.AI_DISABLE_THINKING?.trim() ??
    process.env.LLM_DISABLE_THINKING?.trim() ??
    "";
  return raw.toLowerCase() === "true" || raw.toLowerCase() === "1";
}

function resolveDeepTimeoutMs(explicit?: number): number {
  if (typeof explicit === "number" && Number.isFinite(explicit) && explicit > 0) {
    return Math.max(DEEP_MIN_TIMEOUT_MS, Math.round(explicit));
  }
  const envVal = Number(
    process.env.AI_TIMEOUT_MS?.trim() ?? process.env.LLM_TIMEOUT_MS?.trim() ?? ""
  );
  if (Number.isFinite(envVal) && envVal > 0) {
    return Math.max(DEEP_MIN_TIMEOUT_MS, Math.round(envVal));
  }
  return DEFAULT_DEEP_TIMEOUT_MS;
}

/**
 * 调用 OpenAI-Compatible Chat Completions 接口（默认适配 DeepSeek）
 */
async function callOpenAiCompatibleApi(
  request: {
    temperature: number;
    response_format: { type: "json_object" };
    messages: { role: "system" | "user" | "assistant"; content: string }[];
  },
  config: {
    baseUrl: string;
    apiKey: string;
    model: string;
    timeoutMs: number;
    disableThinking?: boolean;
  }
): Promise<string> {
  const endpoint = `${config.baseUrl.replace(/\/+$/, "")}/chat/completions`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), config.timeoutMs);

  const body: Record<string, unknown> = {
    model: config.model,
    temperature: request.temperature,
    response_format: request.response_format,
    messages: request.messages,
  };
  if (config.disableThinking) {
    body.thinking = { type: "disabled" };
  }

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error(`LLM_HTTP_${response.status}`);
    }

    const payload = (await response.json()) as {
      choices?: Array<{
        message?: {
          content?: string | null;
          reasoning_content?: string | null;
        };
      }>;
    };
    const content = payload.choices?.[0]?.message?.content;
    if (typeof content !== "string" || !content.trim()) {
      throw new Error("LLM_EMPTY_CONTENT");
    }
    return stripMarkdownJsonFence(content);
  } finally {
    clearTimeout(timeout);
  }
}

export interface GenerateReportOptions {
  apiKey?: string;
  baseUrl?: string;
  model?: string;
  timeoutMs?: number;
  disableThinking?: boolean;
}

export interface ControlledDeepReportResult {
  report: DeepPersonalReport | DeepTeacherReport | DeepCrisisReport;
  summary: string;
  modelName: string;
  promptVersion: string;
  safetyStatus: "PASSED" | "FILTERED" | "BLOCKED";
  blockedTerms: string[];
  usedMock: boolean;
  attemptStatus?:
    | "FIRST_PASS"
    | "RETRY_PASS"
    | "FALLBACK_DEGRADED"
    | "LOCAL_MOCK"
    | "CRISIS_SHORT_CIRCUIT";
  engineFacts: DeepEngineFacts | null;
}

function summarizeDeepReport(
  report: DeepPersonalReport | DeepTeacherReport
): string {
  if (report.kind === "PERSONAL") {
    const first = report.overview.split(/[。！？]/u)[0] ?? report.overview;
    return Array.from(first).slice(0, 120).join("");
  }
  return `${report.score.scale}：${report.score.position ?? "多维度画像"}（${report.riskLevel}）`;
}

const RETRY_HINT_BY_REASON: Readonly<Record<string, string>> = {
  INVALID_JSON:
    "上次返回不是合法的单个 JSON 对象。请仅输出一个严格合法的 JSON 对象，不要包含 Markdown 代码围栏或额外说明。",
  INVALID_REPORT:
    "上次输出的字段结构或字数未通过校验（个人版可读正文总字数须在 600–1200 字，overview 120–260 字；咨询师版可读正文总字数须在 700–1300 字，caseOverview 120–260 字，不可增删字段）。请严格按 outputTemplate 修正后重新输出完整 JSON。",
  MISMATCH:
    "上次输出改动了固定事实或候选对象。请原样照抄固定字段、高分原题与选分（含 reverse/scoredScore）、资源/行动/提问候选对象与局限复测说明，不得改动任何字符。",
  UNBOUND_NUMBER:
    "上次自撰正文中出现了未绑定的阿拉伯数字、百分比、量化分值词（如总分/得分/分值/排名/百分位）或“中文数字+计量单位”。请在自撰段落中移除这些量化表达，仅在固定槽位保留引擎数字。",
  SAFETY:
    "上次自撰正文中出现了不合规表达（如临床分档词“轻度/中度/重度/阳性/阴性/高危/低危/无风险/轻微风险”、诊断词汇、无常模比较或非允许英文）。请将其替换为“轻微起伏/有所凸显/较为集中/值得留意”等平和、中性、纯中文的客观表述后重新输出 JSON。",
};

const nonWsCharLen = (s: unknown): number =>
  typeof s === "string" ? Array.from(s.replace(/\s/gu, "")).length : 0;

function estimatePersonalChars(obj: Record<string, unknown>): number {
  let total = nonWsCharLen(obj.overview);
  if (Array.isArray(obj.factorBreakdowns)) {
    for (const f of obj.factorBreakdowns) {
      if (f && typeof f === "object") {
        const rec = f as Record<string, unknown>;
        total +=
          nonWsCharLen(rec.whatItMeasures) +
          nonWsCharLen(rec.currentPattern) +
          nonWsCharLen(rec.dailyImpact);
      }
    }
  }
  if (Array.isArray(obj.highItemHighlights)) {
    for (const h of obj.highItemHighlights) {
      if (h && typeof h === "object") {
        total += nonWsCharLen((h as Record<string, unknown>).explanation);
      }
    }
  }
  if (Array.isArray(obj.protectiveStrengths)) {
    for (const s of obj.protectiveStrengths) {
      total += nonWsCharLen(s);
    }
  }
  if (obj.actionPlan && typeof obj.actionPlan === "object") {
    for (const a of Object.values(obj.actionPlan as Record<string, unknown>)) {
      if (a && typeof a === "object") {
        total += nonWsCharLen((a as Record<string, unknown>).action);
      }
    }
  }
  if (obj.limitationsAndRetest && typeof obj.limitationsAndRetest === "object") {
    const lr = obj.limitationsAndRetest as Record<string, unknown>;
    total +=
      nonWsCharLen(lr.limitations) +
      nonWsCharLen(lr.observationGuide) +
      nonWsCharLen(lr.retest);
  }
  return total;
}

function estimateTeacherChars(obj: Record<string, unknown>): number {
  let total = nonWsCharLen(obj.caseOverview);
  if (Array.isArray(obj.factorInterpretations)) {
    for (const f of obj.factorInterpretations) {
      if (f && typeof f === "object") {
        const rec = f as Record<string, unknown>;
        total +=
          nonWsCharLen(rec.whatItMeasures) +
          nonWsCharLen(rec.campusObservation) +
          nonWsCharLen(rec.hypothesisToVerify);
      }
    }
  }
  if (Array.isArray(obj.factorPatterns)) {
    for (const p of obj.factorPatterns) {
      if (p && typeof p === "object") {
        total += nonWsCharLen((p as Record<string, unknown>).prompt);
      }
    }
  }
  if (Array.isArray(obj.highItemOriginals)) {
    for (const h of obj.highItemOriginals) {
      if (h && typeof h === "object") {
        total += nonWsCharLen((h as Record<string, unknown>).interviewFocus);
      }
    }
  }
  if (Array.isArray(obj.protectiveResources)) {
    for (const p of obj.protectiveResources) {
      if (p && typeof p === "object") {
        total += nonWsCharLen((p as Record<string, unknown>).text);
      }
    }
  }
  if (Array.isArray(obj.questions)) {
    for (const q of obj.questions) {
      if (q && typeof q === "object") {
        const rec = q as Record<string, unknown>;
        total +=
          nonWsCharLen(rec.question) +
          nonWsCharLen(rec.purpose) +
          nonWsCharLen(rec.watchFor);
      }
    }
  }
  if (obj.followUpPlan && typeof obj.followUpPlan === "object") {
    const plan = obj.followUpPlan as Record<string, unknown>;
    for (const key of ["immediateActions", "campusSupport", "referralTriggers"]) {
      const arr = plan[key];
      if (Array.isArray(arr)) {
        for (const s of arr) total += nonWsCharLen(s);
      }
    }
  }
  if (obj.limitationsAndRetest && typeof obj.limitationsAndRetest === "object") {
    const lr = obj.limitationsAndRetest as Record<string, unknown>;
    total +=
      nonWsCharLen(lr.retestWindow) +
      nonWsCharLen(lr.validityNote) +
      nonWsCharLen(lr.nonDiagnosticNote);
  }
  return total;
}

/**
 * 为 1 次轻量重试构建脱敏后的精准结构/字数修正提示（绝不回传敏感正文或放宽任何校验标准）
 */
function buildDeepRetryFeedback(
  reason: string,
  rawContent: string,
  facts: DeepEngineFacts
): string {
  const baseHint =
    RETRY_HINT_BY_REASON[reason] ??
    `上次输出未通过校验（${reason}），请严格遵守 outputTemplate 与规则重新输出合法 JSON。`;
  if (reason !== "INVALID_REPORT") {
    return `校验拒收原因：${reason}。${baseHint}`;
  }

  try {
    const parsedJson: unknown = JSON.parse(rawContent);
    if (!parsedJson || typeof parsedJson !== "object" || Array.isArray(parsedJson)) {
      return `校验拒收原因：${reason}。${baseHint}`;
    }
    const schema =
      facts.kind === "PERSONAL"
        ? DeepPersonalReportSchema
        : DeepTeacherReportSchema;
    const res = schema.safeParse(parsedJson);
    if (res.success) {
      return `校验拒收原因：${reason}。${baseHint}`;
    }

    const details: string[] = [];
    const rec = parsedJson as Record<string, unknown>;
    if (facts.kind === "PERSONAL") {
      const overviewLen = nonWsCharLen(rec.overview);
      if (overviewLen < 120 || overviewLen > 260) {
        details.push(
          `overview 当前为 ${overviewLen} 字（须在 120–260 字之间，建议压缩至 140–200 字）`
        );
      }
      const lr =
        rec.limitationsAndRetest && typeof rec.limitationsAndRetest === "object"
          ? (rec.limitationsAndRetest as Record<string, unknown>)
          : null;
      const obsLen = nonWsCharLen(lr?.observationGuide);
      if (lr && (obsLen < 30 || obsLen > 360)) {
        details.push(
          `observationGuide 当前为 ${obsLen} 字（须在 30–360 字之间）`
        );
      }
      const totalChars = estimatePersonalChars(rec);
      if (totalChars > 1200) {
        const excess = totalChars - 1200;
        details.push(
          `六段可读正文总字数当前约 ${totalChars} 字，超出 1200 字上限 ${excess} 字，请大幅精简各段自撰内容（并可仅保留 1–2 条 protectiveStrengths），使总字数落在 800–1050 字之间`
        );
      } else if (totalChars < 600) {
        const deficit = 600 - 600 + (600 - totalChars);
        details.push(
          `六段可读正文总字数当前约 ${totalChars} 字，距 600 字下限还差 ${deficit} 字，请适度充实自撰内容至 750–950 字`
        );
      }
    } else {
      const ovLen = nonWsCharLen(rec.caseOverview);
      if (ovLen < 120 || ovLen > 260) {
        details.push(
          `caseOverview 当前为 ${ovLen} 字（须在 120–260 字之间，建议控制在 140–200 字）`
        );
      }
      const totalChars = estimateTeacherChars(rec);
      if (totalChars > 1300) {
        const excess = totalChars - 1300;
        details.push(
          `专业报告可读正文总字数当前约 ${totalChars} 字，超出 1300 字上限 ${excess} 字，请精简各段自撰内容并控制候选条目数，使总字数落在 850–1100 字之间`
        );
      } else if (totalChars < 700) {
        const deficit = 700 - totalChars;
        details.push(
          `专业报告可读正文总字数当前约 ${totalChars} 字，距 700 字下限还差 ${deficit} 字，请适度充实自撰内容至 850–1100 字`
        );
      }
    }

    const issueFields = Array.from(
      new Set(
        res.error.issues
          .slice(0, 5)
          .map((iss) => {
            const p = iss.path
              .map((seg) => String(seg).replace(/[^A-Za-z0-9_.-]/g, ""))
              .filter(Boolean)
              .join(".");
            return p || "整体结构";
          })
      )
    );

    const extra = [
      ...details,
      issueFields.length > 0 ? `未通过字段：${issueFields.join("、")}` : "",
    ]
      .filter(Boolean)
      .join("。");
    return `校验拒收原因：${reason}。${extra ? `${extra}。` : ""}${baseHint}`;
  } catch {
    return `校验拒收原因：${reason}。${baseHint}`;
  }
}

/**
 * V1.5 深度报告统一生成入口
 */
export async function generateControlledDeepReport(
  evaluation: EngineEvaluation,
  audience: "PERSONAL" | "TEACHER",
  options?: GenerateReportOptions & {
    consentShareToTeacher?: boolean;
    perspective?: "TEACHER" | "COUNSELOR";
  }
): Promise<ControlledDeepReportResult> {
  if (evaluation.crisisFlag === true) {
    return {
      report: CRISIS,
      summary: CRISIS.message,
      modelName: "crisis-short-circuit",
      promptVersion: DEEP_PROMPT_VERSION,
      safetyStatus: "PASSED",
      blockedTerms: [],
      usedMock: true,
      attemptStatus: "CRISIS_SHORT_CIRCUIT",
      engineFacts: null,
    };
  }

  const rawFacts = adaptEvaluationToDeepFacts(evaluation, audience, {
    consentShareToTeacher: options?.consentShareToTeacher,
  });
  const facts = DeepEngineFactsSchema.parse(rawFacts);
  const plan = buildDeepReportPrompt(facts);
  if (plan.kind === "CRISIS") {
    throw new Error("DEEP_UNEXPECTED_CRISIS_PLAN");
  }

  const effectiveRequest =
    audience === "TEACHER" && options?.perspective === "COUNSELOR"
      ? {
          ...plan.request,
          messages: plan.request.messages.map((m, idx) =>
            idx === 0 && m.role === "system"
              ? {
                  ...m,
                  content: `${m.content}\n补充场景约束（心理咨询师专业同僚视角）：当前受测者可能是成年职场人士、家庭照护者或任意个体来访者，身份未提供。严禁默认其为学生，严禁在自撰字段（caseOverview、campusObservation、hypothesisToVerify、interviewFocus）中虚构校园、课堂、作业、考试、宿舍、室友、班主任、辅导员、家校协同或监护人等校园身份假设；改用“来访者、日常工作与生活功能、重要支持关系、临床会谈观察”等通用临床心理咨询专业同僚表达。固定字段与候选池选项仍须严格按原样照抄以通过校验。`,
                }
              : m
          ),
        }
      : plan.request;

  const mockResult = (
    status: "PASSED" | "FILTERED",
    modelName: string,
    blockedTerms: string[],
    attemptStatus: "LOCAL_MOCK" | "FALLBACK_DEGRADED"
  ): ControlledDeepReportResult => {
    const verified = plan.accept(
      buildDeterministicDeepMockJson(facts, evaluation)
    );
    if (verified.status === "BLOCKED") {
      throw new Error(`DEEP_MOCK_BLOCKED:${verified.reason}`);
    }
    return {
      report: verified.data,
      summary: summarizeDeepReport(verified.data),
      modelName,
      promptVersion: DEEP_PROMPT_VERSION,
      safetyStatus: status === "PASSED" ? verified.status : status,
      blockedTerms,
      usedMock: true,
      attemptStatus,
      engineFacts: facts,
    };
  };

  const apiKey =
    (options?.apiKey !== undefined ? options.apiKey.trim() : undefined) ??
    (process.env.AI_API_KEY?.trim() || process.env.LLM_API_KEY?.trim() || "");
  const baseUrl =
    options?.baseUrl?.trim() ||
    process.env.AI_BASE_URL?.trim() ||
    process.env.LLM_BASE_URL?.trim() ||
    DEFAULT_AI_BASE_URL;
  const model =
    options?.model?.trim() ||
    process.env.AI_MODEL?.trim() ||
    process.env.LLM_MODEL?.trim() ||
    DEFAULT_AI_MODEL;
  const timeoutMs = resolveDeepTimeoutMs(options?.timeoutMs);
  const disableThinking = resolveDisableThinking(options?.disableThinking);

  if (!apiKey) {
    return mockResult("PASSED", "deterministic-deep-mock-v1", [], "LOCAL_MOCK");
  }

  const auditReasons: string[] = [];
  const apiConfig = { baseUrl, apiKey, model, timeoutMs, disableThinking };

  try {
    const firstRaw = await callOpenAiCompatibleApi(effectiveRequest, apiConfig);
    const firstVerified = plan.accept(firstRaw);
    if (firstVerified.status !== "BLOCKED") {
      return {
        report: firstVerified.data,
        summary: summarizeDeepReport(firstVerified.data),
        modelName: model,
        promptVersion: DEEP_PROMPT_VERSION,
        safetyStatus: firstVerified.status,
        blockedTerms: [],
        usedMock: false,
        attemptStatus: "FIRST_PASS",
        engineFacts: facts,
      };
    }

    auditReasons.push(`DEEP_${firstVerified.reason}`);

    const normalizedFirstRaw = firstRaw
      .normalize("NFKC")
      .replace(/[\p{Z}\p{C}\p{M}\p{P}]/gu, "");
    const hitHardSafety =
      firstVerified.reason === "SAFETY" &&
      (filterSafety(firstRaw).status === "BLOCKED" ||
        (isHighRiskFacts(facts) &&
          highRiskDelayHelpPattern.test(normalizedFirstRaw)));

    if (!hitHardSafety) {
      const retryFeedback = buildDeepRetryFeedback(
        firstVerified.reason,
        firstRaw,
        facts
      );
      const retryRequest = {
        ...effectiveRequest,
        messages: [
          ...effectiveRequest.messages,
          {
            role: "user" as const,
            content: retryFeedback,
          },
        ],
      };

      const retryRaw = await callOpenAiCompatibleApi(retryRequest, apiConfig);
      const retryVerified = plan.accept(retryRaw);
      if (retryVerified.status !== "BLOCKED") {
        return {
          report: retryVerified.data,
          summary: summarizeDeepReport(retryVerified.data),
          modelName: model,
          promptVersion: DEEP_PROMPT_VERSION,
          safetyStatus: retryVerified.status,
          blockedTerms: [],
          usedMock: false,
          attemptStatus: "RETRY_PASS",
          engineFacts: facts,
        };
      }
      auditReasons.push(`DEEP_RETRY_${retryVerified.reason}`);
    }
  } catch (err) {
    auditReasons.push(
      err instanceof Error ? err.message : "LLM_REQUEST_FAILED"
    );
  }

  return mockResult(
    "FILTERED",
    `${model}:fallback-deep-mock`,
    auditReasons,
    "FALLBACK_DEGRADED"
  );
}
