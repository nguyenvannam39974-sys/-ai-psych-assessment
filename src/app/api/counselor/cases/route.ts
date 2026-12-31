import { NextResponse } from "next/server";
import { z } from "zod";
import { ScaleCodeSchema, getScaleDefinition } from "@/engine";
import { prisma } from "@/lib/db";
import { requireCounselorSession } from "@/lib/counselor-auth";
import {
  COUNSELOR_SHARE_WHERE,
  hasActiveCounselorConsent,
} from "@/lib/access-control";
import { recordAuditLog } from "@/lib/audit-log";
import {
  ACTIVE_CASE_STATUSES,
  CLIENT_CASE_STATUSES,
  RISK_RANK,
  detectCaseDeterioration,
  detectSensitivePii,
  generateNextCaseCode,
  getPiiViolationMessage,
  parseCaseTags,
  parseValidityFlags,
  type ClientCaseStatus,
} from "@/lib/counselor-cases";
import { mapRiskLevelToBadge } from "@/components/clinical/RiskAndValidityBadges";

const CreateClientCaseSchema = z.object({
  caseCode: z.string().trim().max(32, "脱敏编号最长 32 位").optional(),
  alias: z.string().trim().max(40, "脱敏称呼/备注最长 40 字").optional(),
  status: z.enum(CLIENT_CASE_STATUSES).optional().default("INTAKE"),
  tags: z.array(z.string().trim().min(1).max(16)).max(8).optional(),
});

const CASE_CODE_SAFE_REGEX = /^[A-Za-z0-9\u4e00-\u9fa5_-]{2,32}$/;

/**
 * GET /api/counselor/cases
 * 返回咨询师工作台总览 KPI 与按状态/检索/风险/效度筛选后的脱敏来访者档案列表
 */
export async function GET(request: Request) {
  const auth = await requireCounselorSession(request);
  if (auth.unauthorizedResponse) return auth.unauthorizedResponse;

  const { searchParams } = new URL(request.url);
  const rawTab = (searchParams.get("tab")?.trim().toUpperCase() || "ACTIVE") as
    | "ACTIVE"
    | "ARCHIVED"
    | "ALL";
  const rawStatus = searchParams.get("status")?.trim().toUpperCase() || "";
  const search = searchParams.get("search")?.trim().toLowerCase() || "";
  const riskFilter = (searchParams.get("risk")?.trim().toUpperCase() ||
    "ALL") as "ALL" | "URGENT" | "WATCH" | "NORMAL";
  const excludeInvalid = searchParams.get("excludeInvalid") === "true";

  const sevenDaysAgo = new Date(Date.now() - 7 * 86400_000);

  const allCases = await prisma.clientCase.findMany({
    include: {
      _count: {
        select: { batches: true },
      },
      assessments: {
        where: COUNSELOR_SHARE_WHERE,
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          scaleCode: true,
          totalScore: true,
          scaleVersion: true,
          scoreUnit: true,
          subScoresJson: true,
          riskLevel: true,
          crisisFlag: true,
          validityFlagsJson: true,
          consentShareToTeacher: true,
          consentScope: true,
          consentRevokedAt: true,
          isMinorUnder14: true,
          guardianConsentConfirmed: true,
          sessionTag: true,
          submittedAt: true,
          createdAt: true,
        },
      },
    },
    orderBy: { updatedAt: "desc" },
  });

  const visibleCaseIds = allCases.map((c) => c.id);
  const recentCompletedCount =
    visibleCaseIds.length > 0
      ? await prisma.assessment.count({
          where: {
            clientCaseId: { in: visibleCaseIds },
            AND: [
              COUNSELOR_SHARE_WHERE,
              {
                OR: [
                  { submittedAt: { gte: sevenDaysAgo } },
                  { submittedAt: null, createdAt: { gte: sevenDaysAgo } },
                ],
              },
            ],
          },
        })
      : 0;

  const enriched = allCases.map((c) => {
    const tags = parseCaseTags(c.tagsJson);
    const authorized = [...c.assessments]
      .filter((a) => hasActiveCounselorConsent(a))
      .sort(
        (a, b) =>
          (b.submittedAt ?? b.createdAt).getTime() -
          (a.submittedAt ?? a.createdAt).getTime()
      );

    let highestRiskRank = 0;
    let highestRiskLevel: string | null = null;
    let hasUrgent = false;

    for (const a of authorized) {
      const rank = RISK_RANK[a.riskLevel] ?? 0;
      if (rank > highestRiskRank) {
        highestRiskRank = rank;
        highestRiskLevel = a.riskLevel;
      }
      if (a.riskLevel === "CRITICAL" || a.riskLevel === "HIGH") {
        hasUrgent = true;
      }
    }

    const latest = authorized[0] ?? null;
    const latestValidityFlags = latest
      ? parseValidityFlags(latest.validityFlagsJson)
      : [];
    const hasValidityWarning = latestValidityFlags.length > 0;
    const deteriorationAlerts = detectCaseDeterioration(authorized);
    const hasDeterioration = deteriorationAlerts.length > 0;

    let latestScaleHasTotal = true;
    let latestScaleName = latest?.scaleCode ?? null;
    if (latest) {
      const parsedScale = ScaleCodeSchema.safeParse(latest.scaleCode);
      if (parsedScale.success) {
        const def = getScaleDefinition(parsedScale.data);
        latestScaleHasTotal = def.hasTotalScore;
        latestScaleName = def.shortName;
      }
    }

    const lastActivityAt = latest
      ? (latest.submittedAt ?? latest.createdAt).toISOString()
      : c.updatedAt.toISOString();

    return {
      id: c.id,
      caseCode: c.caseCode,
      alias: c.alias,
      status: c.status as ClientCaseStatus,
      tags,
      archivedAt: c.archivedAt?.toISOString() ?? null,
      createdAt: c.createdAt.toISOString(),
      updatedAt: c.updatedAt.toISOString(),
      lastActivityAt,
      totalPacketCount: c._count.batches,
      authorizedAssessmentCount: authorized.length,
      highestRiskLevel,
      highestRiskBadge: highestRiskLevel
        ? mapRiskLevelToBadge(highestRiskLevel)
        : null,
      hasUrgent,
      hasValidityWarning,
      hasDeterioration,
      deteriorationAlerts,
      latestAssessment: latest
        ? {
            id: latest.id,
            scaleCode: latest.scaleCode,
            scaleName: latestScaleName,
            totalScore:
              latestScaleHasTotal && !latestValidityFlags.includes("INCOMPLETE")
                ? latest.totalScore
                : null,
            riskLevel: latest.riskLevel,
            riskBadge: mapRiskLevelToBadge(latest.riskLevel),
            validityFlags: latestValidityFlags,
            sessionTag: latest.sessionTag ?? null,
            submittedAt: (latest.submittedAt ?? latest.createdAt).toISOString(),
          }
        : null,
    };
  });

  const activeCases = enriched.filter((c) =>
    ACTIVE_CASE_STATUSES.includes(c.status)
  );
  const kpi = {
    activeCount: activeCases.length,
    archivedCount: enriched.filter((c) => c.status === "ARCHIVED").length,
    recentCompletedCount,
    urgentCaseCount: activeCases.filter((c) => c.hasUrgent).length,
    deteriorationAlertCount: activeCases.filter((c) => c.hasDeterioration)
      .length,
  };

  let filtered = enriched;

  if (
    rawStatus === "INTAKE" ||
    rawStatus === "ACTIVE" ||
    rawStatus === "FOLLOW_UP" ||
    rawStatus === "ARCHIVED"
  ) {
    filtered = filtered.filter((c) => c.status === rawStatus);
  } else if (rawTab === "ACTIVE") {
    filtered = filtered.filter((c) => ACTIVE_CASE_STATUSES.includes(c.status));
  } else if (rawTab === "ARCHIVED") {
    filtered = filtered.filter((c) => c.status === "ARCHIVED");
  }

  if (search) {
    filtered = filtered.filter((c) => {
      const matchCode = c.caseCode.toLowerCase().includes(search);
      const matchAlias = (c.alias ?? "").toLowerCase().includes(search);
      const matchTag = c.tags.some((t) => t.toLowerCase().includes(search));
      return matchCode || matchAlias || matchTag;
    });
  }

  if (riskFilter !== "ALL") {
    filtered = filtered.filter((c) => {
      if (riskFilter === "URGENT") return c.hasUrgent;
      if (riskFilter === "WATCH") {
        return !c.hasUrgent && c.highestRiskBadge === "WATCH";
      }
      if (riskFilter === "NORMAL") {
        return (
          !c.hasUrgent &&
          c.highestRiskBadge !== "WATCH" &&
          c.authorizedAssessmentCount > 0
        );
      }
      return true;
    });
  }

  if (excludeInvalid) {
    filtered = filtered.filter((c) => !c.hasValidityWarning || c.hasUrgent);
  }

  filtered.sort((a, b) => {
    if (a.hasUrgent !== b.hasUrgent) return a.hasUrgent ? -1 : 1;
    if (a.hasDeterioration !== b.hasDeterioration) {
      return a.hasDeterioration ? -1 : 1;
    }
    const rankA = a.highestRiskLevel ? (RISK_RANK[a.highestRiskLevel] ?? 0) : 0;
    const rankB = b.highestRiskLevel ? (RISK_RANK[b.highestRiskLevel] ?? 0) : 0;
    if (rankB !== rankA) return rankB - rankA;
    return b.lastActivityAt.localeCompare(a.lastActivityAt);
  });

  return NextResponse.json(
    {
      kpi,
      count: filtered.length,
      cases: filtered,
    },
    { headers: { "Cache-Control": "private, no-store" } }
  );
}

/**
 * POST /api/counselor/cases
 * 创建脱敏来访者档案（未传 caseCode 自动生成递增 C-YYYY-NNN；严格拦截身份证号与手机号）
 */
export async function POST(request: Request) {
  const auth = await requireCounselorSession(request);
  if (auth.unauthorizedResponse) return auth.unauthorizedResponse;

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: "INVALID_JSON", message: "请求体必须为合法 JSON" },
      { status: 400 }
    );
  }

  const parsed = CreateClientCaseSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "VALIDATION_ERROR",
        message: "来访者档案字段不符合要求（请检查脱敏编号或备注长度）",
        details: parsed.error.flatten(),
      },
      { status: 400 }
    );
  }

  const rawCode = parsed.data.caseCode?.trim() || "";
  const rawAlias = parsed.data.alias?.trim() || "";
  const rawTags = Array.from(
    new Set((parsed.data.tags ?? []).map((t) => t.trim()).filter(Boolean))
  );

  if (rawCode) {
    const codePii = detectSensitivePii(rawCode);
    if (codePii) {
      return NextResponse.json(
        {
          error: "PII_DETECTED",
          message: getPiiViolationMessage("脱敏编号", codePii),
        },
        { status: 400 }
      );
    }
    if (!CASE_CODE_SAFE_REGEX.test(rawCode)) {
      return NextResponse.json(
        {
          error: "INVALID_CASE_CODE",
          message:
            "脱敏编号长度须为 2–32 位，仅支持字母、数字、中文、短横线或下划线（如 C-2026-005）。",
        },
        { status: 400 }
      );
    }
  }

  if (rawAlias) {
    const aliasPii = detectSensitivePii(rawAlias);
    if (aliasPii) {
      return NextResponse.json(
        {
          error: "PII_DETECTED",
          message: getPiiViolationMessage("脱敏称呼/备注", aliasPii),
        },
        { status: 400 }
      );
    }
  }

  for (const tag of rawTags) {
    const tagPii = detectSensitivePii(tag);
    if (tagPii) {
      return NextResponse.json(
        {
          error: "PII_DETECTED",
          message: getPiiViolationMessage("议题标签", tagPii),
        },
        { status: 400 }
      );
    }
  }

  const caseCode = rawCode || (await generateNextCaseCode());

  const existing = await prisma.clientCase.findUnique({
    where: { caseCode },
    select: { id: true },
  });
  if (existing) {
    return NextResponse.json(
      {
        error: "DUPLICATE_CASE_CODE",
        message: `脱敏编号「${caseCode}」已存在，请更换其他编号或留空自动生成。`,
      },
      { status: 409 }
    );
  }

  const status = parsed.data.status;
  const created = await prisma.clientCase.create({
    data: {
      caseCode,
      alias: rawAlias || null,
      status,
      tagsJson: rawTags.length > 0 ? JSON.stringify(rawTags) : null,
      ownerCounselorId: auth.session.counselorId,
      organizationName: auth.session.practiceName,
      archivedAt: status === "ARCHIVED" ? new Date() : null,
    },
  });

  await recordAuditLog({
    actorId: auth.session.counselorId,
    actorRole: "COUNSELOR",
    actorName: auth.session.counselorName,
    action: "CREATE_CASE",
    targetType: "CLIENT_CASE",
    targetId: created.id,
    outcome: "ALLOWED",
    meta: { caseCode: created.caseCode, status: created.status },
  });

  return NextResponse.json(
    {
      clientCase: {
        id: created.id,
        caseCode: created.caseCode,
        alias: created.alias,
        status: created.status,
        tags: rawTags,
        ownerCounselorId: created.ownerCounselorId,
        organizationName: created.organizationName,
        archivedAt: created.archivedAt?.toISOString() ?? null,
        createdAt: created.createdAt.toISOString(),
        updatedAt: created.updatedAt.toISOString(),
      },
    },
    { status: 201 }
  );
}
