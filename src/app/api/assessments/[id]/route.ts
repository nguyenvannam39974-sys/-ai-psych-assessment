import { NextResponse } from "next/server";
import {
  ScaleCodeSchema,
  evaluateAssessment,
  getScaleDefinition,
  type SubscaleScore,
} from "@/engine";
import { prisma } from "@/lib/db";
import {
  acceptedReceiptInclude,
  ensureAssessmentReport,
  getAcceptedEvaluation,
} from "@/lib/assessment-report-lifecycle";
import { getSubscaleRange } from "@/lib/scale-metrics";
import { buildRawResponseItems } from "@/lib/raw-responses";
import {
  HELP_SEEKING_BY_BADGE,
  STANDARD_LIMITATIONS,
} from "@/lib/ai/templates";
import { mapRiskLevelToBadge } from "@/components/clinical/RiskAndValidityBadges";
import {
  DeepEngineFactsSchema,
  DeepPersonalReportSchema,
  adaptEvaluationToDeepFacts,
  verifyDeepReportNumbers,
  type DeepPersonalFacts,
  type DeepPersonalReport,
} from "@/lib/ai";

const PERSONAL_VERIFICATION_FALLBACK_NOTICE =
  "本次 AI 解读复核未通过，已按安全规范屏蔽展示，仅保留确定性测量分数供参考。";

const PRIVATE_REPORT_HEADERS = {
  "Cache-Control": "private, no-store",
  Vary: "x-anonymous-token",
};

function privateReportError(status: number) {
  return NextResponse.json(
    {
      error: status === 401 ? "OWNER_REQUIRED" : "NOT_FOUND",
      message:
        status === 401
          ? "请在原施测浏览器打开该评估报告。"
          : "未找到当前身份可读取的评估报告。",
    },
    { status, headers: PRIVATE_REPORT_HEADERS }
  );
}

function reportBuildWaiting(state: string) {
  return NextResponse.json(
    { reportState: state },
    { status: 202, headers: PRIVATE_REPORT_HEADERS }
  );
}

async function getAuthorizedPersonalReport(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!id || id.trim().length < 4) {
    return NextResponse.json(
      { error: "INVALID_ID", message: "无效的报告 ID" },
      { status: 400 }
    );
  }

  const ownerToken = request.headers.get("x-anonymous-token")?.trim();
  if (!ownerToken || ownerToken.length < 4 || ownerToken.length > 128) {
    return privateReportError(401);
  }

  const assessment = await prisma.assessment.findFirst({
    where: { id, user: { anonymousToken: ownerToken } },
    include: {
      aiReports: {
        where: { audience: "PERSONAL" },
        orderBy: { createdAt: "desc" },
        take: 1,
      },
    },
  });

  if (!assessment) return privateReportError(404);
  if (
    assessment.aiReports.length === 0 &&
    ["PENDING", "RUNNING", "FAILED"].includes(assessment.reportBuildState ?? "")
  ) {
    return reportBuildWaiting(assessment.reportBuildState!);
  }

  const parsedScale = ScaleCodeSchema.safeParse(assessment.scaleCode);
  if (!parsedScale.success) {
    return NextResponse.json(
      { error: "UNSUPPORTED_SCALE", message: "量表类型不受支持" },
      { status: 400 }
    );
  }

  const scale = getScaleDefinition(parsedScale.data);
  const dateStr = (assessment.submittedAt ?? assessment.createdAt)
    .toISOString()
    .slice(0, 10);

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

  const badge = mapRiskLevelToBadge(assessment.riskLevel);
  if (validityFlags.includes("INCOMPLETE")) {
    return NextResponse.json({
      id: assessment.id,
      reportVersion: "v1" as const,
      incompleteBlocked: true,
      riskLevel: "NONE",
      riskBadge: "NORMAL",
      report: {
        scale: scale.code,
        name: scale.name,
        date: dateStr,
        totalScore: null as null,
        factors: [],
        validityFlags,
        state:
          "本次作答不完整，按测量规范不作分段评估，已中止生成常规解读。建议返回量表库补全全部题目后重新施测。",
        advice: [],
        limitations: STANDARD_LIMITATIONS,
        helpSeeking: HELP_SEEKING_BY_BADGE.NORMAL,
      },
    });
  }

  const factors = subScores.map((sub) => {
    const range = getSubscaleRange(sub.key, scale.code);
    return {
      name: sub.name,
      score: sub.score,
      min: range.min,
      max: range.max,
      position: sub.label,
    };
  });

  const savedReportRow = assessment.aiReports[0] ?? null;
  let parsedRawJson: unknown = null;
  let verificationFailed = false;
  let verificationReason: string | null = null;

  if (savedReportRow?.contentJson) {
    try {
      parsedRawJson = JSON.parse(savedReportRow.contentJson);
    } catch {
      verificationFailed = true;
      verificationReason = "INVALID_STORED_JSON";
    }
  }

  let verifiedDeepReport: DeepPersonalReport | null = null;
  let verifiedEngineFacts: DeepPersonalFacts | null = null;

  if (savedReportRow && !verificationFailed) {
    const deepSchema = DeepPersonalReportSchema.safeParse(parsedRawJson);
    if (!deepSchema.success) {
      verificationFailed = true;
      verificationReason = "DEEP_SCHEMA_MISMATCH";
    } else {
      try {
        const storedAnswers = JSON.parse(assessment.answersJson) as Record<
          string,
          number
        >;
        const acceptedFacts = getAcceptedEvaluation(assessment);
        if (assessment.evaluationSnapshotJson && !acceptedFacts) {
          throw new Error("UNVERIFIED_ACCEPTED_FACTS");
        }
        const reEval =
          acceptedFacts ??
          evaluateAssessment({
            scaleCode: scale.code,
            answers: storedAnswers,
            durationSec: assessment.durationSec,
          });
        const adapted = adaptEvaluationToDeepFacts(
          { ...reEval, crisisFlag: false },
          "PERSONAL"
        );
        const checkedFacts = DeepEngineFactsSchema.safeParse(adapted);
        if (!checkedFacts.success || checkedFacts.data.kind !== "PERSONAL") {
          verificationFailed = true;
          verificationReason = "DEEP_FACTS_REBUILD_FAILED";
        } else {
          const verified = verifyDeepReportNumbers(
            deepSchema.data,
            checkedFacts.data
          );
          if (
            verified.status === "BLOCKED" ||
            verified.data.kind !== "PERSONAL"
          ) {
            verificationFailed = true;
            verificationReason = `DEEP_VERIFY_${verified.status === "BLOCKED" ? verified.reason : "KIND_MISMATCH"}`;
          } else {
            verifiedDeepReport = verified.data;
            verifiedEngineFacts = checkedFacts.data;
          }
        }
      } catch (err) {
        verificationFailed = true;
        verificationReason =
          err instanceof Error ? err.message : "DEEP_VERIFY_EXCEPTION";
      }
    }
  }

  const totalScore = scale.hasTotalScore ? assessment.totalScore : null;
  const position = verifiedDeepReport?.score.position ?? assessment.riskLevel;

  const compatState = verificationFailed
    ? PERSONAL_VERIFICATION_FALLBACK_NOTICE
    : verifiedDeepReport?.overview ?? "本次测评已完成，暂无可展示的解读正文。";
  const compatAdvice =
    verificationFailed || !verifiedDeepReport
      ? []
      : [
          verifiedDeepReport.actionPlan.today10Min,
          verifiedDeepReport.actionPlan.twoWeekHabits,
          verifiedDeepReport.actionPlan.whenToSeekHelp,
        ];
  const compatLimitations =
    verifiedDeepReport?.limitationsAndRetest.limitations ?? STANDARD_LIMITATIONS;
  const compatHelpSeeking =
    verifiedDeepReport?.actionPlan.whenToSeekHelp.action ??
    HELP_SEEKING_BY_BADGE[badge];

  const reportPayload =
    totalScore === null
      ? {
          scale: scale.code,
          name: scale.name,
          date: dateStr,
          totalScore: null as null,
          factors,
          validityFlags,
          state: compatState,
          advice: compatAdvice,
          limitations: compatLimitations,
          helpSeeking: compatHelpSeeking,
        }
      : {
          scale: scale.code,
          name: scale.name,
          date: dateStr,
          totalScore,
          position,
          ...(factors.length > 0 ? { factors } : {}),
          validityFlags,
          state: compatState,
          advice: compatAdvice,
          limitations: compatLimitations,
          helpSeeking: compatHelpSeeking,
        };

  let parsedAnswers: Record<string, number> = {};
  try {
    parsedAnswers = assessment.answersJson
      ? (JSON.parse(assessment.answersJson) as Record<string, number>)
      : {};
  } catch {
    parsedAnswers = {};
  }
  const highItemIds = new Set<number>(
    (verifiedEngineFacts?.topHighItems ?? [])
      .map((item) => Number(item.itemId))
      .filter((n) => Number.isFinite(n))
  );
  const rawResponseItems = buildRawResponseItems(
    scale,
    parsedAnswers,
    highItemIds
  );

  return NextResponse.json({
    id: assessment.id,
    reportVersion: verifiedDeepReport ? ("v1.5" as const) : ("v1" as const),
    reportVerificationFailed: verificationFailed,
    ...(verificationReason ? { verificationReason } : {}),
    scaleName: scale.name,
    date: dateStr,
    durationSec: assessment.durationSec,
    riskLevel: assessment.riskLevel,
    riskBadge: badge,
    rawResponseItems,
    ...(verifiedDeepReport && verifiedEngineFacts
      ? {
          deepReport: verifiedDeepReport,
          engineFacts: verifiedEngineFacts,
        }
      : {}),
    report: reportPayload,
  });
}

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const response = await getAuthorizedPersonalReport(request, context);
  for (const [key, value] of Object.entries(PRIVATE_REPORT_HEADERS)) {
    response.headers.set(key, value);
  }
  return response;
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const anonymousToken = request.headers.get("x-anonymous-token")?.trim();
  if (!anonymousToken || anonymousToken.length < 4 || anonymousToken.length > 128) {
    return privateReportError(401);
  }
  const owned = await prisma.assessment.findFirst({
    where: { id, user: { anonymousToken } },
    include: acceptedReceiptInclude,
  });
  if (!owned) return privateReportError(404);
  const { receipt } = await ensureAssessmentReport(owned);
  return NextResponse.json(
    {
      reportState:
        receipt.reportBuildState ?? (receipt.aiReports.length ? "READY" : "PENDING"),
    },
    { headers: PRIVATE_REPORT_HEADERS }
  );
}
