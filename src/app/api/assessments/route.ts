import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import {
  ScaleCodeSchema,
  evaluateAssessment,
  type EngineEvaluation,
} from "@/engine";
import {
  evaluateAsqProtocol,
  type AsqProtocolEvaluation,
} from "@/lib/asq-protocol";
import { prisma } from "@/lib/db";
import { getScaleMetadata } from "@/engine/scale-registry-metadata";
import { mapRiskLevelToBadge } from "@/components/clinical/RiskAndValidityBadges";
import {
  acceptedReceiptInclude,
  ensureAssessmentReport,
  getAcceptedEvaluation,
  parseSavedPersonalReport,
  type AcceptedReceipt,
} from "@/lib/assessment-report-lifecycle";
import { resolveEffectiveAiConfig } from "@/lib/ai/runtime-config";

const ItemStatesSchema = z.object({
  items: z.record(z.string(), z.enum(["ANSWERED", "REFUSED", "MISSED", "SKIPPED"])),
  ageGroup: z.enum(["YOUTH_10_24", "ADULT", "UNSPECIFIED"]).optional(),
  translationVersion: z.string().trim().max(120).optional(),
  priorPositiveDetected: z.boolean().optional(),
});

const SubmitAssessmentRequestSchema = z.object({
  anonymousToken: z.string().trim().min(4).max(128),
  scaleCode: ScaleCodeSchema,
  answers: z.record(z.string(), z.number().finite()),
  itemStates: ItemStatesSchema.optional(),
  durationSec: z.number().min(0).max(86400),
  mode: z.enum(["PERSONAL", "SCHOOL"]).default("PERSONAL"),
  batchAccessCode: z.string().trim().min(1).max(64).optional(),
  studentNo: z.string().trim().min(2).max(32).optional(),
  consentShareToTeacher: z.boolean().default(false),
  consentScope: z.enum(["NONE", "COUNSELOR", "BOTH"]).optional(),
  /// 未显式传入时，若 .env 配置了 AI_API_KEY 则自动启用受控大模型生成报告
  consentAiProcessing: z.boolean().optional(),
  isMinorUnder14: z.boolean().default(false),
  guardianConsentConfirmed: z.boolean().default(false),
  eventUid: z.string().trim().min(6).max(80).optional(),
});

type Submission = z.infer<typeof SubmitAssessmentRequestSchema>;
type ConsentScope = "NONE" | "COUNSELOR";
type Tx = Prisma.TransactionClient;
const NOTICE_VERSION = "2026-V1.5";

class SubmissionError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string
  ) {
    super(message);
  }
}

function sameReceiptContext(
  row: AcceptedReceipt,
  data: Submission,
  batchId: string | null
): boolean {
  return (
    row.user.anonymousToken === data.anonymousToken &&
    row.batchId === batchId &&
    row.scaleCode === data.scaleCode &&
    row.mode === (batchId ? "SCHOOL" : data.mode)
  );
}

function resolvedSharing(
  input: Submission,
  batch: { clientCaseId: string | null } | null
): ConsentScope {
  if (!batch?.clientCaseId || (input.isMinorUnder14 && !input.guardianConsentConfirmed)) {
    return "NONE";
  }
  const requested =
    input.consentScope ?? (input.consentShareToTeacher ? "COUNSELOR" : "NONE");
  return requested === "COUNSELOR" || requested === "BOTH" ? "COUNSELOR" : "NONE";
}

async function acceptSubmission(
  tx: Tx,
  input: Submission,
  evaluation: EngineEvaluation,
  asq: AsqProtocolEvaluation | null,
  defaultAiEnabled: boolean,
  now: Date
) {
  const batch = input.batchAccessCode
    ? await tx.batch.findUnique({
        where: { accessCode: input.batchAccessCode },
        include: {
          clientCase: { select: { id: true, ownerCounselorId: true } },
        },
      })
    : null;
  if (input.batchAccessCode && !batch) {
    throw new SubmissionError(404, "BATCH_NOT_FOUND", "未找到对应的施测组合包。");
  }

  const initial = input.eventUid
    ? await tx.assessment.findUnique({
        where: { eventUid: input.eventUid },
        include: acceptedReceiptInclude,
      })
    : null;
  if (initial) {
    if (!sameReceiptContext(initial, input, batch?.id ?? null)) {
      throw new SubmissionError(
        409,
        "EVENT_CONTEXT_MISMATCH",
        "无法确认本次回执与原提交一致。"
      );
    }
    return { receipt: initial, deduplicated: true };
  }
  if (batch?.status === "CLOSED") {
    throw new SubmissionError(409, "BATCH_CLOSED", "该施测组合包已关闭。");
  }

  const participantCode = input.studentNo ?? null;
  let user = await tx.user.findUnique({
    where: { anonymousToken: input.anonymousToken },
  });
  if (!user) {
    const taken = participantCode
      ? await tx.user.findUnique({
          where: { studentNo: participantCode },
          select: { id: true },
        })
      : null;
    user = await tx.user.create({
      data: {
        role: batch || input.mode === "SCHOOL" ? "STUDENT" : "PERSONAL",
        name: participantCode
          ? `受测者 ${participantCode.slice(0, 2)}***${participantCode.slice(-2)}`
          : "现场施测受测者",
        anonymousToken: input.anonymousToken,
        studentNo: !taken ? participantCode : null,
      },
    });
  }

  const scope = resolvedSharing(input, batch);
  const caseId = scope === "COUNSELOR" ? batch?.clientCaseId ?? null : null;
  const recipient =
    scope === "COUNSELOR"
      ? batch?.clientCase?.ownerCounselorId ?? batch?.creatorId ?? null
      : null;

  const requestedAi = input.consentAiProcessing ?? defaultAiEnabled;
  const maySendAi =
    requestedAi && (!input.isMinorUnder14 || input.guardianConsentConfirmed);

  const metadata = getScaleMetadata(input.scaleCode);
  const blocked = evaluation.validityFlags.includes("INCOMPLETE");
  const states = asq
    ? {
        items: asq.normalizedItemStates,
        ageGroup: asq.ageGroup,
        translationVersion: asq.translationVersion,
        priorPositiveDetected:
          asq.q1ToQ4PositiveItems.length > 0 || asq.acuityResult === "YES",
      }
    : input.itemStates ?? null;

  const a = await tx.assessment.create({
    data: {
      userId: user.id,
      batchId: batch?.id ?? null,
      clientCaseId: caseId,
      sessionTag: caseId ? batch?.sessionTag ?? null : null,
      mode: batch ? "SCHOOL" : input.mode,
      scaleCode: evaluation.scaleCode,
      scaleVersion: metadata?.versionCode ?? "1.0",
      answersJson: JSON.stringify(input.answers),
      itemStatesJson: states ? JSON.stringify(states) : null,
      totalScore: evaluation.persistedTotalScore,
      rawSumScore: evaluation.rawTotalScore,
      scoreUnit: metadata?.scoreUnit ?? null,
      subScoresJson: JSON.stringify(evaluation.subScores),
      evaluationSnapshotJson: JSON.stringify(evaluation),
      participantCode,
      riskLevel: evaluation.riskLevel,
      crisisFlag: false,
      durationSec: Math.round(input.durationSec),
      validityFlagsJson: JSON.stringify(evaluation.validityFlags),
      consentShareToTeacher: scope !== "NONE",
      consentScope: scope,
      consentAiProcessing: maySendAi,
      isMinorUnder14: input.isMinorUnder14,
      guardianConsentConfirmed: input.guardianConsentConfirmed,
      eventUid: input.eventUid ?? null,
      engineVersion: evaluation.engineVersion,
      status: blocked ? "IN_PROGRESS" : "COMPLETED",
      submittedAt: now,
      reportBuildState: blocked ? "BLOCKED" : "PENDING",
    },
  });
  if (caseId) {
    await tx.clientCase.update({
      where: { id: caseId },
      data: { updatedAt: now },
    });
  }

  const commonConsent = {
    assessmentId: a.id,
    userId: user.id,
    batchId: batch?.id ?? null,
    clientCaseId: caseId,
    noticeVersion: NOTICE_VERSION,
    isMinorUnder14: input.isMinorUnder14,
    guardianConsentConfirmed: input.guardianConsentConfirmed,
    grantedAt: now,
  };
  const grants: Prisma.ConsentRecordCreateManyInput[] = [];
  if (scope === "COUNSELOR" && recipient) {
    grants.push({
      ...commonConsent,
      recipientRole: "COUNSELOR",
      recipientId: recipient,
      purpose: "个体评估与会谈参考",
      fieldsScope: "scores,subScores,rawResponses,deepReport",
      granted: true,
    });
  }
  grants.push({
    ...commonConsent,
    recipientRole: "AI_PROCESSOR",
    recipientId: maySendAi
      ? "external-controlled-llm"
      : "local-deterministic-only",
    purpose: maySendAi ? "受控生成非诊断辅助解读" : "仅本地确定性解读",
    fieldsScope: maySendAi
      ? "scaleCode,scores,subScores,topHighItems"
      : "local_only",
    granted: maySendAi,
  });
  await tx.consentRecord.createMany({ data: grants });

  return {
    receipt: await tx.assessment.findUniqueOrThrow({
      where: { id: a.id },
      include: acceptedReceiptInclude,
    }),
    deduplicated: false,
  };
}

function fail(status: number, error: string, message: string) {
  return NextResponse.json(
    { error, message },
    { status, headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return fail(400, "INVALID_JSON", "提交内容不是有效的 JSON。");
  }
  const parsed = SubmitAssessmentRequestSchema.safeParse(body);
  if (!parsed.success) {
    return fail(400, "VALIDATION_ERROR", "提交参数不符合规范。");
  }
  const input = parsed.data;
  let evaluation: EngineEvaluation;
  try {
    evaluation = evaluateAssessment({
      scaleCode: input.scaleCode,
      answers: input.answers,
      durationSec: input.durationSec,
    });
  } catch {
    return fail(400, "INVALID_ANSWERS", "作答数据校验失败。");
  }

  const asq =
    input.scaleCode === "ASQ"
      ? evaluateAsqProtocol({
          answers: input.answers,
          itemStates: input.itemStates,
        })
      : null;

  // 由专业心理咨询师结合原卷与会谈自行评估风险，系统不自动触发危机中断弹窗
  evaluation = { ...evaluation, crisisFlag: false };
  if (
    asq?.normalizedItemStates["5"] === "MISSED" &&
    !evaluation.validityFlags.includes("INCOMPLETE")
  ) {
    evaluation = {
      ...evaluation,
      validityFlags: [...evaluation.validityFlags, "INCOMPLETE"],
    };
  }

  const effectiveAi = await resolveEffectiveAiConfig();
  let accepted: Awaited<ReturnType<typeof acceptSubmission>>;
  try {
    const transaction = () =>
      prisma.$transaction((tx) =>
        acceptSubmission(
          tx,
          input,
          evaluation,
          asq,
          effectiveAi.active,
          new Date()
        )
      );
    try {
      accepted = await transaction();
    } catch (e) {
      if (
        input.eventUid &&
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === "P2002"
      ) {
        accepted = await transaction();
      } else {
        throw e;
      }
    }
  } catch (e) {
    return e instanceof SubmissionError
      ? fail(e.status, e.code, e.message)
      : fail(503, "SUBMISSION_NOT_CONFIRMED", "暂未确认提交结果；请重试。");
  }

  let latest = accepted.receipt;
  let engineFacts: Awaited<ReturnType<typeof ensureAssessmentReport>>["engineFacts"];
  try {
    const generated = await ensureAssessmentReport(latest);
    latest = generated.receipt;
    engineFacts = generated.engineFacts;
  } catch {
    /* accepted receipt remains authoritative */
  }

  const snapshot = getAcceptedEvaluation(latest);
  const saved = latest.aiReports[0];
  const report = parseSavedPersonalReport(saved);
  const blocked = latest.reportBuildState === "BLOCKED";
  const submittedAt = (latest.submittedAt ?? latest.createdAt).toISOString();

  return NextResponse.json(
    {
      assessmentId: latest.id,
      eventUid: latest.eventUid,
      ...(accepted.deduplicated ? { deduplicated: true } : {}),
      asqScreeningStatus: asq
        ? snapshot?.validityFlags.includes("INCOMPLETE")
          ? "INCOMPLETE_NOT_INTERPRETABLE"
          : asq.asqScreeningStatus
        : null,
      reportId: saved?.id ?? null,
      reportState: latest.reportBuildState ?? (saved ? "READY" : "PENDING"),
      ...(blocked
        ? {
            incompleteBlocked: true,
            incompleteNotice: "作答不完整，不作分段评估，已中止常规 AI 解读",
          }
        : {}),
      riskBadge: mapRiskLevelToBadge(latest.riskLevel),
      evaluation: snapshot ?? {
        crisisFlag: false,
        riskLevel: latest.riskLevel,
      },
      ...(engineFacts ? { engineFacts } : {}),
      report: report ?? null,
      aiMeta: saved
        ? {
            modelName: saved.modelName,
            promptVersion: saved.promptVersion,
            safetyStatus: saved.safetyStatus,
            usedMock: saved.sourceKind !== "REMOTE_LLM",
            sourceKind: saved.sourceKind,
          }
        : null,
      submittedAt,
    },
    {
      status: accepted.deduplicated ? 200 : 201,
      headers: { "Cache-Control": "no-store" },
    }
  );
}
