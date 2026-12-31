import { NextResponse } from "next/server";
import { z } from "zod";
import {
  ScaleCodeSchema,
  getScaleDefinition,
  type SubscaleScore,
} from "@/engine";
import { prisma } from "@/lib/db";
import { requireCounselorSession } from "@/lib/counselor-auth";
import {
  COUNSELOR_SHARE_WHERE,
  VISIBLE_COUNSELOR_NOTE_WHERE,
  checkCounselorCaseAccess,
  hasActiveCounselorConsent,
} from "@/lib/access-control";
import {
  CLIENT_CASE_STATUSES,
  detectCaseDeterioration,
  detectSensitivePii,
  getPiiViolationMessage,
  parseBatchScaleCodes,
  parseCaseTags,
  parseValidityFlags,
} from "@/lib/counselor-cases";
import {
  buildCaseAnalytics,
  parseAnswersRecord,
} from "@/lib/counselor-analytics";
import { mapRiskLevelToBadge } from "@/components/clinical/RiskAndValidityBadges";

const PatchClientCaseSchema = z.object({
  status: z.enum(CLIENT_CASE_STATUSES).optional(),
  alias: z
    .string()
    .trim()
    .max(40, "脱敏称呼/备注最长 40 字")
    .nullable()
    .optional(),
  tags: z.array(z.string().trim().min(1).max(16)).max(8).optional(),
});

/**
 * GET /api/counselor/cases/[id]
 * 返回单个来访者档案元数据、纵向统计分析、关联施测包进度、已授权历次测评与脱敏会谈简记
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireCounselorSession(request);
  if (auth.unauthorizedResponse) return auth.unauthorizedResponse;

  const { id } = await context.params;
  if (!id || id.trim().length < 4) {
    return NextResponse.json(
      { error: "INVALID_ID", message: "无效的个案档案 ID" },
      { status: 400 }
    );
  }

  const access = await checkCounselorCaseAccess(auth.session, id, "VIEW_CASE");
  if (access.errorResponse) return access.errorResponse;

  const clientCase = await prisma.clientCase.findUnique({
    where: { id },
    include: {
      batches: {
        orderBy: { createdAt: "desc" },
        include: {
          assessments: {
            orderBy: { createdAt: "desc" },
            select: {
              id: true,
              scaleCode: true,
              riskLevel: true,
              consentShareToTeacher: true,
              consentScope: true,
              consentRevokedAt: true,
              isMinorUnder14: true,
              guardianConsentConfirmed: true,
              submittedAt: true,
              createdAt: true,
            },
          },
        },
      },
      assessments: {
        where: COUNSELOR_SHARE_WHERE,
        orderBy: { createdAt: "desc" },
        include: {
          batch: {
            select: {
              id: true,
              accessCode: true,
              title: true,
              sessionTag: true,
            },
          },
          aiReports: {
            where: { audience: { in: ["COUNSELOR", "TEACHER"] } },
            orderBy: { createdAt: "desc" },
            take: 1,
            select: {
              id: true,
              audience: true,
              contentJson: true,
              modelName: true,
              sourceKind: true,
              reviewedById: true,
              reviewedAt: true,
            },
          },
        },
      },
      notes: {
        where: VISIBLE_COUNSELOR_NOTE_WHERE,
        orderBy: { createdAt: "desc" },
        include: {
          assessment: {
            select: {
              id: true,
              scaleCode: true,
              sessionTag: true,
              submittedAt: true,
              createdAt: true,
            },
          },
        },
      },
    },
  });

  if (!clientCase) {
    return NextResponse.json(
      { error: "NOT_FOUND", message: "未找到对应的来访者档案" },
      { status: 404 }
    );
  }

  const sortedAuthorized = [...clientCase.assessments]
    .filter((a) => hasActiveCounselorConsent(a))
    .sort(
      (a, b) =>
        (b.submittedAt ?? b.createdAt).getTime() -
        (a.submittedAt ?? a.createdAt).getTime()
    );

  const assessments = sortedAuthorized.map((a) => {
    const parsedScale = ScaleCodeSchema.safeParse(a.scaleCode);
    const scaleDef = parsedScale.success
      ? getScaleDefinition(parsedScale.data)
      : null;
    const validityFlags = parseValidityFlags(a.validityFlagsJson);
    const isIncomplete = validityFlags.includes("INCOMPLETE");

    let subScores: SubscaleScore[] = [];
    try {
      subScores = a.subScoresJson
        ? (JSON.parse(a.subScoresJson) as SubscaleScore[])
        : [];
    } catch {
      subScores = [];
    }

    let position = "";
    if (isIncomplete) {
      position = "作答不完整，不作分段评估";
    } else {
      const rawReport = a.aiReports[0]?.contentJson;
      if (rawReport) {
        try {
          const parsedReport = JSON.parse(rawReport) as {
            score?: { position?: string };
          };
          position = parsedReport.score?.position ?? "";
        } catch {
          position = "";
        }
      }
    }

    return {
      id: a.id,
      scaleCode: a.scaleCode,
      scaleName: scaleDef?.name ?? a.scaleCode,
      scaleShortName: scaleDef?.shortName ?? a.scaleCode,
      hasTotalScore: scaleDef ? scaleDef.hasTotalScore : true,
      isNonClinical: scaleDef?.isNonClinical === true,
      totalScore:
        (!scaleDef || scaleDef.hasTotalScore) && !isIncomplete
          ? a.totalScore
          : null,
      subScores,
      position,
      riskLevel: a.riskLevel,
      riskBadge: mapRiskLevelToBadge(a.riskLevel),
      crisisFlag: false,
      durationSec: a.durationSec,
      validityFlags,
      sessionTag: a.sessionTag ?? a.batch?.sessionTag ?? null,
      batch: a.batch
        ? {
            id: a.batch.id,
            accessCode: a.batch.accessCode,
            title: a.batch.title,
          }
        : null,
      answers: parseAnswersRecord(a.answersJson),
      submittedAt: (a.submittedAt ?? a.createdAt).toISOString(),
    };
  });

  const packets = clientCase.batches.map((b) => {
    const scaleCodes = parseBatchScaleCodes(b);
    const packetLink = `/assess/packet/${encodeURIComponent(b.accessCode)}`;
    const scaleProgress = scaleCodes.map((code) => {
      const latestAny = b.assessments.find((a) => a.scaleCode === code);
      if (!latestAny) {
        return {
          scaleCode: code,
          completed: false,
          consentShareToTeacher: null as boolean | null,
          assessmentId: null as string | null,
          riskBadge: null as "URGENT" | "WATCH" | "NORMAL" | null,
          submittedAt: null as string | null,
        };
      }
      if (!hasActiveCounselorConsent(latestAny)) {
        return {
          scaleCode: code,
          completed: true,
          consentShareToTeacher: false,
          assessmentId: null,
          riskBadge: null,
          submittedAt: (
            latestAny.submittedAt ?? latestAny.createdAt
          ).toISOString(),
        };
      }
      return {
        scaleCode: code,
        completed: true,
        consentShareToTeacher: true,
        assessmentId: latestAny.id,
        riskBadge: mapRiskLevelToBadge(latestAny.riskLevel),
        submittedAt: (
          latestAny.submittedAt ?? latestAny.createdAt
        ).toISOString(),
      };
    });

    return {
      id: b.id,
      title: b.title,
      accessCode: b.accessCode,
      sessionTag: b.sessionTag ?? null,
      status: b.status,
      scaleCodes,
      packetLink,
      completedCount: scaleProgress.filter((s) => s.completed).length,
      scaleProgress,
      createdAt: b.createdAt.toISOString(),
    };
  });

  const deteriorationAlerts = detectCaseDeterioration(sortedAuthorized);

  const analytics = buildCaseAnalytics(
    sortedAuthorized.map((a) => ({
      id: a.id,
      scaleCode: a.scaleCode,
      scaleVersion: a.scaleVersion,
      scoreUnit: a.scoreUnit,
      rawSumScore: a.rawSumScore,
      totalScore: a.totalScore,
      subScoresJson: a.subScoresJson,
      answersJson: a.answersJson,
      riskLevel: a.riskLevel,
      crisisFlag: false,
      validityFlagsJson: a.validityFlagsJson,
      consentShareToTeacher: a.consentShareToTeacher,
      consentScope: a.consentScope,
      consentRevokedAt: a.consentRevokedAt,
      isMinorUnder14: a.isMinorUnder14,
      guardianConsentConfirmed: a.guardianConsentConfirmed,
      sessionTag: a.sessionTag ?? a.batch?.sessionTag ?? null,
      submittedAt: a.submittedAt,
      createdAt: a.createdAt,
    }))
  );

  const notes = clientCase.notes.map((n) => ({
    id: n.id,
    clientCaseId: n.clientCaseId,
    assessmentId: n.assessmentId,
    sessionTag: n.sessionTag ?? n.assessment?.sessionTag ?? null,
    authorId: n.authorId ?? null,
    authorName: n.authorName ?? null,
    content: n.content,
    createdAt: n.createdAt.toISOString(),
    assessment: n.assessment
      ? {
          id: n.assessment.id,
          scaleCode: n.assessment.scaleCode,
          sessionTag: n.assessment.sessionTag ?? null,
          submittedAt: (
            n.assessment.submittedAt ?? n.assessment.createdAt
          ).toISOString(),
        }
      : null,
  }));

  return NextResponse.json({
    clientCase: {
      id: clientCase.id,
      caseCode: clientCase.caseCode,
      alias: clientCase.alias,
      status: clientCase.status,
      tags: parseCaseTags(clientCase.tagsJson),
      archivedAt: clientCase.archivedAt?.toISOString() ?? null,
      createdAt: clientCase.createdAt.toISOString(),
      updatedAt: clientCase.updatedAt.toISOString(),
    },
    deteriorationAlerts,
    analytics,
    notes,
    packets,
    assessments,
  });
}

/**
 * PATCH /api/counselor/cases/[id]
 * 更新来访者档案状态、脱敏备注与议题标签
 */
export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireCounselorSession(request);
  if (auth.unauthorizedResponse) return auth.unauthorizedResponse;

  const { id } = await context.params;
  const access = await checkCounselorCaseAccess(auth.session, id, "EDIT_CASE");
  if (access.errorResponse) return access.errorResponse;

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: "INVALID_JSON", message: "请求体必须为合法 JSON" },
      { status: 400 }
    );
  }

  const parsed = PatchClientCaseSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "VALIDATION_ERROR",
        message: "更新参数不符合规范",
        details: parsed.error.flatten(),
      },
      { status: 400 }
    );
  }

  const existing = await prisma.clientCase.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json(
      { error: "NOT_FOUND", message: "未找到对应的来访者档案" },
      { status: 404 }
    );
  }

  if (parsed.data.alias !== undefined && parsed.data.alias !== null) {
    const aliasPii = detectSensitivePii(parsed.data.alias);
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

  let normalizedTags: string[] | undefined;
  if (parsed.data.tags !== undefined) {
    normalizedTags = Array.from(
      new Set(parsed.data.tags.map((t) => t.trim()).filter(Boolean))
    );
    for (const tag of normalizedTags) {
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
  }

  const nextStatus = parsed.data.status ?? existing.status;
  let nextArchivedAt = existing.archivedAt;
  if (parsed.data.status !== undefined) {
    if (parsed.data.status === "ARCHIVED") {
      nextArchivedAt = existing.archivedAt ?? new Date();
    } else {
      nextArchivedAt = null;
    }
  }

  const updated = await prisma.clientCase.update({
    where: { id },
    data: {
      status: nextStatus,
      archivedAt: nextArchivedAt,
      ...(parsed.data.alias !== undefined
        ? { alias: parsed.data.alias ? parsed.data.alias.trim() : null }
        : {}),
      ...(normalizedTags !== undefined
        ? {
            tagsJson:
              normalizedTags.length > 0 ? JSON.stringify(normalizedTags) : null,
          }
        : {}),
    },
  });

  return NextResponse.json({
    clientCase: {
      id: updated.id,
      caseCode: updated.caseCode,
      alias: updated.alias,
      status: updated.status,
      tags: parseCaseTags(updated.tagsJson),
      archivedAt: updated.archivedAt?.toISOString() ?? null,
      createdAt: updated.createdAt.toISOString(),
      updatedAt: updated.updatedAt.toISOString(),
    },
  });
}
