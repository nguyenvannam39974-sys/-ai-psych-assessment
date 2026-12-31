import { NextResponse } from "next/server";
import {
  ScaleCodeSchema,
  evaluateAssessment,
  getScaleDefinition,
  type SubscaleScore,
} from "@/engine";
import {
  DeepEngineFactsSchema,
  DeepTeacherReportSchema,
  adaptEvaluationToDeepFacts,
  verifyDeepReportNumbers,
  type DeepTeacherFacts,
  type DeepTeacherReport,
} from "@/lib/ai";
import { getAcceptedEvaluation } from "@/lib/assessment-report-lifecycle";
import { hasActiveCounselorConsent } from "@/lib/access-control";
import {
  maskParticipantCode,
  maskParticipantName,
} from "@/lib/counselor-cases";
import { prisma } from "@/lib/db";
import {
  buildRawResponseItems,
  type RawResponseItem,
} from "@/lib/raw-responses";
import { getScaleTotalRange } from "@/lib/scale-metrics";
import { mapRiskLevelToBadge } from "@/components/clinical/RiskAndValidityBadges";

const CLINICAL_VERIFICATION_FALLBACK_NOTICE =
  "本次辅助报告复核未通过，已按安全规范屏蔽展示，请直接依据上方确定性测量数据开展会谈。";

/**
 * 咨询师端单次测评完整详情加载与服务端安全复核逻辑：
 * - 强校验来访者有效授权（未授权或已撤回一律 403，零泄露）
 * - 确定性重建 engineFacts 与原始逐题明细 rawResponseItems
 * - 对 V1.5 深度报告执行严格 fail-closed 数值与安全护栏复核
 */
export async function buildClinicalAssessmentDetailResponse(
  id: string,
  options?: {
    includeRaw?: boolean;
    authorizedCaseId?: string;
  }
): Promise<NextResponse> {
  const includeRaw = options?.includeRaw !== false;
  if (!id || id.trim().length < 4) {
    return NextResponse.json(
      { error: "INVALID_ID", message: "无效的测评记录 ID" },
      { status: 400 }
    );
  }

  const assessment = await prisma.assessment.findUnique({
    where: { id },
    include: {
      user: {
        select: {
          id: true,
          name: true,
          studentNo: true,
          schoolName: true,
          grade: true,
          className: true,
        },
      },
      batch: {
        select: {
          id: true,
          title: true,
          accessCode: true,
          mode: true,
          caseRef: true,
          clientCaseId: true,
          sessionTag: true,
        },
      },
      clientCase: {
        select: {
          id: true,
          caseCode: true,
          alias: true,
          status: true,
        },
      },
      aiReports: {
        where: { audience: { in: ["COUNSELOR", "TEACHER"] } },
        orderBy: { createdAt: "desc" },
        take: 1,
      },
    },
  });

  if (!assessment) {
    return NextResponse.json(
      { error: "NOT_FOUND", message: "未找到对应的测评记录" },
      { status: 404 }
    );
  }

  if (
    options?.authorizedCaseId !== assessment.clientCaseId ||
    !hasActiveCounselorConsent(assessment)
  ) {
    return NextResponse.json(
      {
        error: "CONSENT_REQUIRED",
        message: assessment.consentRevokedAt
          ? "来访者已撤回对心理咨询师的查看授权（403）"
          : "来访者未授权心理咨询师查看本次测评详情（403）",
      },
      { status: 403 }
    );
  }

  const parsedScale = ScaleCodeSchema.safeParse(assessment.scaleCode);
  const scale = parsedScale.success
    ? getScaleDefinition(parsedScale.data)
    : null;

  let subScores: SubscaleScore[] = [];
  let validityFlags: string[] = [];
  try {
    subScores = assessment.subScoresJson
      ? (JSON.parse(assessment.subScoresJson) as SubscaleScore[])
      : [];
  } catch {
    subScores = [];
  }
  try {
    validityFlags = assessment.validityFlagsJson
      ? (JSON.parse(assessment.validityFlagsJson) as string[])
      : [];
  } catch {
    validityFlags = [];
  }

  let rebuiltFacts: DeepTeacherFacts | null = null;
  let extraMetrics: Record<string, number | boolean | string> | null = null;
  let rawResponseItems: RawResponseItem[] = [];

  if (scale) {
    let storedAnswers: Record<string, number> = {};
    try {
      const parsedAnswers = JSON.parse(assessment.answersJson);
      if (
        parsedAnswers &&
        typeof parsedAnswers === "object" &&
        !Array.isArray(parsedAnswers)
      ) {
        storedAnswers = parsedAnswers as Record<string, number>;
      }
    } catch {
      storedAnswers = {};
    }

    let topHighItemIds = new Set<number>();
    try {
      const reEval =
        getAcceptedEvaluation(assessment) ??
        evaluateAssessment({
          scaleCode: scale.code,
          answers: storedAnswers,
          durationSec: assessment.durationSec,
        });
      extraMetrics = reEval.extraMetrics;
      topHighItemIds = new Set(reEval.topHighItems.map((item) => item.itemId));
      if (!reEval.validityFlags.includes("INCOMPLETE")) {
        const adapted = adaptEvaluationToDeepFacts(
          { ...reEval, crisisFlag: false },
          "TEACHER",
          { consentShareToTeacher: true }
        );
        const checkedFacts = DeepEngineFactsSchema.safeParse(adapted);
        if (checkedFacts.success && checkedFacts.data.kind === "TEACHER") {
          rebuiltFacts = checkedFacts.data;
        }
      }
    } catch {
      rebuiltFacts = null;
    }

    if (includeRaw) {
      rawResponseItems = buildRawResponseItems(
        scale,
        storedAnswers,
        topHighItemIds
      );
    }
  }

  let verifiedDeepTeacherReport: DeepTeacherReport | null = null;
  let reportVersion: "v1.5-deep" | "none" = "none";
  let teacherReportVerificationFailed = false;
  let verificationReason: string | null = null;

  const savedRow = assessment.aiReports[0] ?? null;
  if (savedRow?.contentJson && scale) {
    let parsedRaw: unknown = null;
    try {
      parsedRaw = JSON.parse(savedRow.contentJson);
    } catch {
      teacherReportVerificationFailed = true;
      verificationReason = "INVALID_STORED_JSON";
    }

    if (!teacherReportVerificationFailed && parsedRaw !== null) {
      const deepSchema = DeepTeacherReportSchema.safeParse(parsedRaw);
      if (!deepSchema.success) {
        teacherReportVerificationFailed = true;
        verificationReason = "DEEP_REPORT_SCHEMA_MISMATCH";
      } else if (!rebuiltFacts) {
        teacherReportVerificationFailed = true;
        verificationReason = "DEEP_FACTS_REBUILD_FAILED";
      } else {
        const verified = verifyDeepReportNumbers(deepSchema.data, rebuiltFacts);
        if (
          verified.status === "BLOCKED" ||
          verified.data.kind !== "TEACHER"
        ) {
          teacherReportVerificationFailed = true;
          verificationReason = `DEEP_VERIFY_${verified.status === "BLOCKED" ? verified.reason : "KIND_MISMATCH"}`;
        } else {
          verifiedDeepTeacherReport = verified.data;
          reportVersion = "v1.5-deep";
        }
      }
    }
  }

  let itemStates: unknown = null;
  if (assessment.itemStatesJson) {
    try {
      itemStates = JSON.parse(assessment.itemStatesJson);
    } catch {
      itemStates = null;
    }
  }

  const derivedSourceKind = !savedRow
    ? "LOCAL_TEMPLATE"
    : savedRow.sourceKind !== "LOCAL_TEMPLATE"
      ? savedRow.sourceKind
      : savedRow.modelName.includes("fallback")
        ? "FALLBACK_TEMPLATE"
        : savedRow.modelName.includes("mock")
          ? "LOCAL_TEMPLATE"
          : "REMOTE_LLM";

  return NextResponse.json({
    id: assessment.id,
    scaleCode: assessment.scaleCode,
    scaleVersion: assessment.scaleVersion,
    scaleName: scale?.name ?? assessment.scaleCode,
    isNonClinical: scale?.isNonClinical === true,
    totalScore: scale && !scale.hasTotalScore ? null : assessment.totalScore,
    rawSumScore: assessment.rawSumScore ?? null,
    scoreUnit: assessment.scoreUnit ?? null,
    totalRange: scale ? getScaleTotalRange(scale.code) : null,
    subScores,
    extraMetrics,
    itemStates,
    riskLevel: assessment.riskLevel,
    riskBadge: mapRiskLevelToBadge(assessment.riskLevel),
    crisisFlag: false,
    sessionTag: assessment.sessionTag ?? assessment.batch?.sessionTag ?? null,
    clientCase: assessment.clientCase,
    consentScope: assessment.consentScope,
    consentAiProcessing: assessment.consentAiProcessing,
    validity: {
      durationSec: assessment.durationSec,
      flags: validityFlags,
    },
    submittedAt: (assessment.submittedAt ?? assessment.createdAt).toISOString(),
    student: {
      id: assessment.user.id,
      maskedName: maskParticipantName(assessment.user.name),
      maskedStudentNo: maskParticipantCode(
        assessment.participantCode ?? assessment.user.studentNo
      ),
      schoolName: assessment.user.schoolName,
      grade: assessment.user.grade,
      className: assessment.user.className,
    },
    batch: assessment.batch,
    reportVersion,
    reportMeta: savedRow
      ? {
          id: savedRow.id,
          audience: savedRow.audience,
          modelName: savedRow.modelName,
          sourceKind: derivedSourceKind,
          safetyStatus: savedRow.safetyStatus,
          generatedAt: savedRow.createdAt.toISOString(),
          reviewedById: savedRow.reviewedById ?? null,
          reviewedAt: savedRow.reviewedAt?.toISOString() ?? null,
        }
      : {
          id: null,
          audience: "COUNSELOR",
          modelName: "none",
          sourceKind: derivedSourceKind,
          safetyStatus: "PASSED",
          generatedAt: (
            assessment.submittedAt ?? assessment.createdAt
          ).toISOString(),
          reviewedById: null,
          reviewedAt: null,
        },
    engineFacts: rebuiltFacts,
    rawResponseIncluded: includeRaw,
    rawResponseItems,
    deepTeacherReport: verifiedDeepTeacherReport,
    teacherReport: verifiedDeepTeacherReport,
    teacherReportVerificationFailed,
    ...(teacherReportVerificationFailed
      ? {
          verificationReason,
          teacherReportFallbackNotice: CLINICAL_VERIFICATION_FALLBACK_NOTICE,
        }
      : {}),
  });
}
