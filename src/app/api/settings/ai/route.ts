import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { recordAuditLog } from "@/lib/audit-log";
import { resolveLocalCounselorSession } from "@/lib/counselor-auth";
import {
  AI_PROVIDER_CONFIG_ID,
  clampAiTimeoutMs,
  getPublicAiSettings,
  normalizeBaseUrl,
  readEnvAiConfig,
  testExternalAiConnection,
  validateApiBaseUrl,
} from "@/lib/ai/runtime-config";

const NO_STORE = { "Cache-Control": "no-store" } as const;

const UpdateAiSettingsSchema = z.object({
  mode: z.enum(["ENV_DEFAULT", "CUSTOM_API", "DISABLED"]),
  providerLabel: z.string().trim().max(60).optional(),
  baseUrl: z.string().trim().max(300).optional(),
  apiKey: z.string().trim().max(400).optional(),
  clearApiKey: z.boolean().optional(),
  model: z.string().trim().max(120).optional(),
  timeoutMs: z.number().finite().min(25_000).max(120_000).optional(),
  disableThinking: z.boolean().optional(),
});

const TestAiSettingsSchema = z.object({
  useEnv: z.boolean().optional(),
  baseUrl: z.string().trim().max(300).optional(),
  apiKey: z.string().trim().max(400).optional(),
  model: z.string().trim().max(120).optional(),
  disableThinking: z.boolean().optional(),
});

function fail(status: number, error: string, message: string) {
  return NextResponse.json({ error, message }, { status, headers: NO_STORE });
}

/**
 * GET /api/settings/ai
 * 获取顶部设置区当前外部模型配置（API Key 仅返回脱敏掩码）
 */
export async function GET() {
  try {
    const settings = await getPublicAiSettings();
    return NextResponse.json(settings, { headers: NO_STORE });
  } catch {
    return fail(500, "SETTINGS_READ_FAILED", "暂时无法读取外部模型配置。");
  }
}

/**
 * PUT /api/settings/ai
 * 保存顶部设置区的独立外部大模型 API 配置，保存后立即对后续量表分析生效
 */
export async function PUT(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return fail(400, "INVALID_JSON", "请求体不是有效的 JSON。");
  }

  const parsed = UpdateAiSettingsSchema.safeParse(body);
  if (!parsed.success) {
    return fail(
      400,
      "VALIDATION_ERROR",
      "配置参数不符合规范，请检查接口地址、模型名称与超时范围（25–120 秒）。"
    );
  }

  const input = parsed.data;
  const existing = await prisma.aiProviderConfig
    .findUnique({ where: { id: AI_PROVIDER_CONFIG_ID } })
    .catch(() => null);

  const nextProviderLabel =
    input.providerLabel !== undefined
      ? input.providerLabel || "自定义 OpenAI 兼容接口"
      : existing?.providerLabel || "自定义 OpenAI 兼容接口";

  const rawBaseUrl =
    input.baseUrl !== undefined ? input.baseUrl : existing?.baseUrl ?? "";
  let nextBaseUrl = "";
  if (rawBaseUrl.trim()) {
    const checked = validateApiBaseUrl(rawBaseUrl);
    if (!checked.ok) {
      return fail(400, "INVALID_BASE_URL", checked.message);
    }
    nextBaseUrl = checked.normalized;
  }

  const nextModel =
    input.model !== undefined ? input.model : existing?.model ?? "";

  let nextApiKey = existing?.apiKey ?? "";
  if (input.clearApiKey) {
    nextApiKey = "";
  } else if (input.apiKey !== undefined && input.apiKey.length > 0) {
    nextApiKey = input.apiKey;
  }

  const nextTimeoutMs = clampAiTimeoutMs(
    input.timeoutMs ?? existing?.timeoutMs
  );
  const nextDisableThinking =
    input.disableThinking ?? existing?.disableThinking ?? false;

  if (input.mode === "CUSTOM_API") {
    if (!nextBaseUrl) {
      return fail(
        400,
        "BASE_URL_REQUIRED",
        "启用独立外部 API 时，请填写有效的 API Base URL。"
      );
    }
    if (!nextApiKey) {
      return fail(
        400,
        "API_KEY_REQUIRED",
        "启用独立外部 API 时，请填写有效的 API Key。"
      );
    }
    if (!nextModel) {
      return fail(
        400,
        "MODEL_REQUIRED",
        "启用独立外部 API 时，请填写要调用的模型名称（Model）。"
      );
    }
  }

  await prisma.aiProviderConfig.upsert({
    where: { id: AI_PROVIDER_CONFIG_ID },
    create: {
      id: AI_PROVIDER_CONFIG_ID,
      mode: input.mode,
      providerLabel: nextProviderLabel,
      baseUrl: nextBaseUrl,
      apiKey: nextApiKey,
      model: nextModel,
      timeoutMs: nextTimeoutMs,
      disableThinking: nextDisableThinking,
    },
    update: {
      mode: input.mode,
      providerLabel: nextProviderLabel,
      baseUrl: nextBaseUrl,
      apiKey: nextApiKey,
      model: nextModel,
      timeoutMs: nextTimeoutMs,
      disableThinking: nextDisableThinking,
    },
  });

  const session = await resolveLocalCounselorSession().catch(() => null);
  if (session) {
    await recordAuditLog({
      actorId: session.counselorId,
      actorRole: "COUNSELOR",
      actorName: session.counselorName,
      action: "AI_SETTINGS_UPDATE",
      targetType: "AI_PROVIDER_CONFIG",
      targetId: AI_PROVIDER_CONFIG_ID,
      outcome: "ALLOWED",
      meta: {
        mode: input.mode,
        providerLabel: nextProviderLabel,
        hasCustomApiKey: Boolean(nextApiKey),
        model: nextModel || null,
        timeoutMs: nextTimeoutMs,
        disableThinking: nextDisableThinking,
      },
    });
  }

  const settings = await getPublicAiSettings();
  return NextResponse.json(settings, { headers: NO_STORE });
}

/**
 * POST /api/settings/ai
 * 实时测试外部模型 API 连通性（支持直接测试表单中尚未保存的参数，留空 Key 时沿用已存密钥）
 */
export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return fail(400, "INVALID_JSON", "请求体不是有效的 JSON。");
  }

  const parsed = TestAiSettingsSchema.safeParse(body);
  if (!parsed.success) {
    return fail(400, "VALIDATION_ERROR", "测试参数格式无效。");
  }

  const input = parsed.data;
  if (input.useEnv) {
    const env = readEnvAiConfig();
    if (!env.configured) {
      return NextResponse.json(
        {
          ok: false,
          latencyMs: 0,
          message: "当前服务器 .env 尚未配置 AI_API_KEY，无法测试默认环境变量接口。",
        },
        { headers: NO_STORE }
      );
    }
    const result = await testExternalAiConnection({
      baseUrl: env.baseUrl,
      apiKey: env.apiKey,
      model: env.model,
      disableThinking: env.disableThinking,
    });
    return NextResponse.json(result, { headers: NO_STORE });
  }

  const existing = await prisma.aiProviderConfig
    .findUnique({ where: { id: AI_PROVIDER_CONFIG_ID } })
    .catch(() => null);

  const baseUrl = normalizeBaseUrl(
    input.baseUrl?.trim() || existing?.baseUrl || ""
  );
  const apiKey = input.apiKey?.trim() || existing?.apiKey?.trim() || "";
  const model = input.model?.trim() || existing?.model?.trim() || "";
  const disableThinking =
    input.disableThinking ?? existing?.disableThinking ?? false;

  const result = await testExternalAiConnection({
    baseUrl,
    apiKey,
    model,
    disableThinking,
  });

  return NextResponse.json(result, { headers: NO_STORE });
}
