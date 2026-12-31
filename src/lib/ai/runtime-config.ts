import { prisma } from "@/lib/db";
import {
  DEFAULT_AI_BASE_URL,
  DEFAULT_AI_MODEL,
  DEFAULT_DEEP_TIMEOUT_MS,
  DEEP_MIN_TIMEOUT_MS,
} from "@/lib/ai/client";

export type AiConfigMode = "ENV_DEFAULT" | "CUSTOM_API" | "DISABLED";

export interface EffectiveAiConfig {
  /** 当前是否允许调用外部大模型参与量表深度分析 */
  active: boolean;
  /** 当前实际生效的配置来源 */
  source: "CUSTOM_API" | "ENV_DEFAULT" | "LOCAL_ONLY";
  providerLabel: string;
  baseUrl: string;
  apiKey: string;
  model: string;
  timeoutMs: number;
  disableThinking: boolean;
}

export interface PublicAiSettings {
  mode: AiConfigMode;
  effectiveSource: "CUSTOM_API" | "ENV_DEFAULT" | "LOCAL_ONLY";
  effectiveActive: boolean;
  effectiveModel: string | null;
  effectiveProviderLabel: string;
  custom: {
    providerLabel: string;
    baseUrl: string;
    model: string;
    hasApiKey: boolean;
    maskedApiKey: string | null;
    timeoutMs: number;
    disableThinking: boolean;
    updatedAt: string | null;
  };
  env: {
    configured: boolean;
    baseUrl: string;
    model: string;
    disableThinking: boolean;
  };
}

export const AI_PROVIDER_CONFIG_ID = "default";
export const MAX_AI_TIMEOUT_MS = 120_000;

export function maskSecretKey(raw: string): string | null {
  const key = raw.trim();
  if (!key) return null;
  if (key.length <= 8) {
    return `${key.slice(0, 2)}****`;
  }
  return `${key.slice(0, 4)}****${key.slice(-4)}`;
}

export function normalizeBaseUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, "");
  // 容错：若用户误把末尾的 /chat/completions 一并粘贴进来，自动剥离
  return trimmed.replace(/\/chat\/completions$/i, "").replace(/\/+$/, "");
}

export function validateApiBaseUrl(
  raw: string
): { ok: true; normalized: string } | { ok: false; message: string } {
  const normalized = normalizeBaseUrl(raw);
  if (!normalized) {
    return { ok: false, message: "请填写外部模型 API 地址（Base URL）。" };
  }
  let parsed: URL;
  try {
    parsed = new URL(normalized);
  } catch {
    return {
      ok: false,
      message: "API 地址格式无效，请以 https:// 或 http:// 开头。",
    };
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return {
      ok: false,
      message: "API 地址仅支持 https:// 或 http:// 协议。",
    };
  }
  if (!parsed.hostname) {
    return { ok: false, message: "API 地址缺少有效主机名。" };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, message: "API 地址中不得内嵌账号或密码。" };
  }
  return { ok: true, normalized };
}

export function clampAiTimeoutMs(ms: number | undefined): number {
  if (typeof ms !== "number" || !Number.isFinite(ms)) {
    return DEFAULT_DEEP_TIMEOUT_MS;
  }
  return Math.min(
    MAX_AI_TIMEOUT_MS,
    Math.max(DEEP_MIN_TIMEOUT_MS, Math.round(ms))
  );
}

/**
 * 同步读取 .env 默认外部大模型配置（保留供无数据库场景与回退判断使用）
 */
export function readEnvAiConfig(): {
  configured: boolean;
  baseUrl: string;
  apiKey: string;
  model: string;
  timeoutMs: number;
  disableThinking: boolean;
} {
  const flag = process.env.AI_EXTERNAL_PROCESSING_ENABLED?.trim().toLowerCase();
  const explicitlyDisabled = flag === "false" || flag === "0";
  const apiKey = explicitlyDisabled
    ? ""
    : process.env.AI_API_KEY?.trim() || process.env.LLM_API_KEY?.trim() || "";
  const baseUrl = normalizeBaseUrl(
    process.env.AI_BASE_URL?.trim() ||
      process.env.LLM_BASE_URL?.trim() ||
      DEFAULT_AI_BASE_URL
  );
  const model =
    process.env.AI_MODEL?.trim() ||
    process.env.LLM_MODEL?.trim() ||
    DEFAULT_AI_MODEL;
  const envTimeout = Number(
    process.env.AI_TIMEOUT_MS?.trim() ?? process.env.LLM_TIMEOUT_MS?.trim() ?? ""
  );
  const timeoutMs = Number.isFinite(envTimeout) && envTimeout > 0
    ? clampAiTimeoutMs(envTimeout)
    : DEFAULT_DEEP_TIMEOUT_MS;
  const rawThink =
    process.env.AI_DISABLE_THINKING?.trim() ??
    process.env.LLM_DISABLE_THINKING?.trim() ??
    "";
  const disableThinking =
    rawThink.toLowerCase() === "true" || rawThink.toLowerCase() === "1";

  return {
    configured: apiKey.length > 0,
    baseUrl,
    apiKey,
    model,
    timeoutMs,
    disableThinking,
  };
}

function parseMode(raw: string | null | undefined): AiConfigMode {
  if (raw === "CUSTOM_API" || raw === "DISABLED" || raw === "ENV_DEFAULT") {
    return raw;
  }
  return "ENV_DEFAULT";
}

/**
 * 解析当前系统实际生效的外部大模型配置：
 * 1. 若顶部设置区明确设为 DISABLED，则强制走本地确定性深度模板；
 * 2. 若顶部设置区设为 CUSTOM_API 且独立 API 参数完备，则优先使用独立 API；
 * 3. 其余情况自动回退至 .env 环境配置（未配置则走本地确定性深度模板）。
 */
export async function resolveEffectiveAiConfig(): Promise<EffectiveAiConfig> {
  const env = readEnvAiConfig();
  let stored = null;
  try {
    stored = await prisma.aiProviderConfig.findUnique({
      where: { id: AI_PROVIDER_CONFIG_ID },
    });
  } catch {
    stored = null;
  }

  const mode = parseMode(stored?.mode);

  if (mode === "DISABLED") {
    return {
      active: false,
      source: "LOCAL_ONLY",
      providerLabel: "仅本地确定性模板",
      baseUrl: "",
      apiKey: "",
      model: "",
      timeoutMs: DEFAULT_DEEP_TIMEOUT_MS,
      disableThinking: false,
    };
  }

  if (mode === "CUSTOM_API" && stored) {
    const validUrl = validateApiBaseUrl(stored.baseUrl);
    const apiKey = stored.apiKey.trim();
    const model = stored.model.trim();
    if (validUrl.ok && apiKey && model) {
      return {
        active: true,
        source: "CUSTOM_API",
        providerLabel: stored.providerLabel.trim() || "独立外部模型 API",
        baseUrl: validUrl.normalized,
        apiKey,
        model,
        timeoutMs: clampAiTimeoutMs(stored.timeoutMs),
        disableThinking: stored.disableThinking,
      };
    }
  }

  if (env.configured) {
    return {
      active: true,
      source: "ENV_DEFAULT",
      providerLabel: "系统环境变量（.env）",
      baseUrl: env.baseUrl,
      apiKey: env.apiKey,
      model: env.model,
      timeoutMs: env.timeoutMs,
      disableThinking: env.disableThinking,
    };
  }

  return {
    active: false,
    source: "LOCAL_ONLY",
    providerLabel: "本地确定性模板",
    baseUrl: "",
    apiKey: "",
    model: "",
    timeoutMs: DEFAULT_DEEP_TIMEOUT_MS,
    disableThinking: false,
  };
}

/**
 * 构建返回给前端设置区的安全配置视图（绝不包含明文 API Key）
 */
export async function getPublicAiSettings(): Promise<PublicAiSettings> {
  const env = readEnvAiConfig();
  const stored = await prisma.aiProviderConfig
    .findUnique({ where: { id: AI_PROVIDER_CONFIG_ID } })
    .catch(() => null);
  const effective = await resolveEffectiveAiConfig();

  const mode = parseMode(stored?.mode);
  const storedKey = stored?.apiKey.trim() ?? "";

  return {
    mode,
    effectiveSource: effective.source,
    effectiveActive: effective.active,
    effectiveModel: effective.active ? effective.model : null,
    effectiveProviderLabel: effective.providerLabel,
    custom: {
      providerLabel: stored?.providerLabel ?? "自定义 OpenAI 兼容接口",
      baseUrl: stored?.baseUrl ?? "",
      model: stored?.model ?? "",
      hasApiKey: storedKey.length > 0,
      maskedApiKey: maskSecretKey(storedKey),
      timeoutMs: clampAiTimeoutMs(stored?.timeoutMs),
      disableThinking: stored?.disableThinking ?? false,
      updatedAt: stored?.updatedAt ? stored.updatedAt.toISOString() : null,
    },
    env: {
      configured: env.configured,
      baseUrl: env.baseUrl,
      model: env.model,
      disableThinking: env.disableThinking,
    },
  };
}

/**
 * 实时测试 OpenAI-Compatible 接口连通性（仅做最小化问答验证，绝不回显密钥）
 */
export async function testExternalAiConnection(params: {
  baseUrl: string;
  apiKey: string;
  model: string;
  disableThinking?: boolean;
}): Promise<{
  ok: boolean;
  latencyMs: number;
  statusCode?: number;
  message: string;
}> {
  const urlCheck = validateApiBaseUrl(params.baseUrl);
  if (!urlCheck.ok) {
    return { ok: false, latencyMs: 0, message: urlCheck.message };
  }
  const apiKey = params.apiKey.trim();
  const model = params.model.trim();
  if (!apiKey) {
    return { ok: false, latencyMs: 0, message: "请先填写 API Key 再进行连通性测试。" };
  }
  if (!model) {
    return { ok: false, latencyMs: 0, message: "请先填写模型名称（Model）再进行测试。" };
  }

  const endpoint = `${urlCheck.normalized}/chat/completions`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);
  const startedAt = Date.now();

  const payload: Record<string, unknown> = {
    model,
    temperature: 0,
    max_tokens: 16,
    messages: [
      { role: "system", content: "你是一个连通性测试助手，仅回复 OK。" },
      { role: "user", content: "请回复 OK" },
    ],
  };
  if (params.disableThinking) {
    payload.thinking = { type: "disabled" };
  }

  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const latencyMs = Date.now() - startedAt;

    if (!res.ok) {
      if (res.status === 401 || res.status === 403) {
        return {
          ok: false,
          latencyMs,
          statusCode: res.status,
          message: `鉴权失败（HTTP ${res.status}），请检查 API Key 是否有效或具备该模型权限。`,
        };
      }
      if (res.status === 404) {
        return {
          ok: false,
          latencyMs,
          statusCode: res.status,
          message: `接口或模型未找到（HTTP 404），请核对 Base URL（无需附带 /chat/completions）与模型名称「${model}」。`,
        };
      }
      return {
        ok: false,
        latencyMs,
        statusCode: res.status,
        message: `外部模型接口返回异常状态（HTTP ${res.status}），请检查服务商配额与参数配置。`,
      };
    }

    const json = (await res.json().catch(() => null)) as {
      choices?: Array<{ message?: { content?: string | null } }>;
    } | null;
    const content = json?.choices?.[0]?.message?.content;
    if (typeof content !== "string" || !content.trim()) {
      return {
        ok: false,
        latencyMs,
        statusCode: res.status,
        message: "接口返回 HTTP 200 但未包含有效回复内容，请确认该接口兼容 OpenAI Chat Completions 格式。",
      };
    }

    return {
      ok: true,
      latencyMs,
      statusCode: res.status,
      message: `连接成功！模型「${model}」响应正常（耗时 ${latencyMs} ms）。`,
    };
  } catch (err) {
    const latencyMs = Date.now() - startedAt;
    const isAbort =
      err instanceof Error &&
      (err.name === "AbortError" || err.message.toLowerCase().includes("abort"));
    return {
      ok: false,
      latencyMs,
      message: isAbort
        ? "连接超时（超过 15 秒未响应），请检查网络连通性或尝试开启「关闭思考模式」。"
        : "无法连接到目标 API 地址，请检查域名、网络或本地代理设置。",
    };
  } finally {
    clearTimeout(timeout);
  }
}
