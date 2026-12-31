import { randomUUID } from "node:crypto";
import type { Assessment, AiReport, Prisma } from "@prisma/client";
import { EngineEvaluationSchema, type EngineEvaluation } from "@/engine";
import { generateControlledDeepReport } from "@/lib/ai";
import {
  readEnvAiConfig,
  resolveEffectiveAiConfig,
  type EffectiveAiConfig,
} from "@/lib/ai/runtime-config";
import { prisma } from "@/lib/db";

export const acceptedReceiptInclude = {
  user: { select: { anonymousToken: true } },
  aiReports: { where: { audience: "PERSONAL" }, orderBy: { createdAt: "desc" }, take: 1 },
} as const satisfies Prisma.AssessmentInclude;

export type AcceptedReceipt = Prisma.AssessmentGetPayload<{
  include: typeof acceptedReceiptInclude;
}>;
type Result = Awaited<ReturnType<typeof generateControlledDeepReport>>;
type Audience = "PERSONAL" | "COUNSELOR";
const LEASE_MS = 180_000;

/**
 * 同步判定 .env 环境变量是否配置了外部大模型 Key（供纯同步场景兼容使用）
 */
export function isExternalAiConfigured(): boolean {
  return readEnvAiConfig().configured;
}

export function getAcceptedEvaluation(
  record: Pick<
    Assessment,
    | "evaluationSnapshotJson"
    | "scaleCode"
    | "engineVersion"
    | "totalScore"
    | "riskLevel"
    | "crisisFlag"
  >
): EngineEvaluation | null {
  if (!record.evaluationSnapshotJson) return null;
  try {
    const parsed = EngineEvaluationSchema.safeParse(
      JSON.parse(record.evaluationSnapshotJson)
    );
    if (!parsed.success) return null;
    const e = parsed.data;
    return e.scaleCode === record.scaleCode &&
      e.engineVersion === record.engineVersion &&
      e.persistedTotalScore === record.totalScore &&
      e.riskLevel === record.riskLevel &&
      e.crisisFlag === record.crisisFlag
      ? e
      : null;
  } catch {
    return null;
  }
}

function reportSource(result: Result): string {
  if (!result.usedMock) return "REMOTE_LLM";
  return result.modelName.includes("fallback")
    ? "FALLBACK_TEMPLATE"
    : "LOCAL_TEMPLATE";
}

function reportData(
  assessmentId: string,
  audience: Audience,
  result: Result
): Prisma.AiReportUncheckedCreateInput {
  return {
    assessmentId,
    audience,
    summary: result.summary,
    contentJson: JSON.stringify(result.report),
    modelName: result.modelName,
    sourceKind: reportSource(result),
    promptVersion: result.promptVersion,
    safetyStatus: result.safetyStatus,
    blockedTermsJson: result.blockedTerms.length
      ? JSON.stringify(result.blockedTerms)
      : null,
    disclaimerIncluded: true,
  };
}

function professionalAudience(
  row: Pick<Assessment, "consentScope" | "consentRevokedAt">
): Audience[] {
  if (row.consentRevokedAt) return [];
  if (row.consentScope === "COUNSELOR" || row.consentScope === "BOTH") {
    return ["COUNSELOR"];
  }
  return [];
}

async function hasCurrentExternalPermission(
  row: Assessment,
  effectiveConfig: EffectiveAiConfig
): Promise<boolean> {
  if (
    !effectiveConfig.active ||
    !row.consentAiProcessing ||
    (row.isMinorUnder14 && !row.guardianConsentConfirmed)
  ) {
    return false;
  }
  const grant = await prisma.consentRecord.findFirst({
    where: {
      assessmentId: row.id,
      userId: row.userId,
      recipientRole: "AI_PROCESSOR",
      granted: true,
      revokedAt: null,
    },
    select: { id: true },
  });
  return Boolean(grant);
}

export function parseSavedPersonalReport(
  report: Pick<AiReport, "contentJson"> | undefined
): unknown {
  if (!report) return null;
  try {
    return JSON.parse(report.contentJson);
  } catch {
    return null;
  }
}

export async function ensureAssessmentReport(
  initial: AcceptedReceipt
): Promise<{ receipt: AcceptedReceipt; engineFacts?: Result["engineFacts"] }> {
  if (
    initial.aiReports.length ||
    !initial.reportBuildState ||
    initial.reportBuildState === "BLOCKED" ||
    initial.reportBuildState === "READY"
  ) {
    return { receipt: initial };
  }
  const evaluation = getAcceptedEvaluation(initial);
  if (!evaluation) return { receipt: initial };
  const token = randomUUID();
  const now = new Date();
  const acquired = await prisma.assessment.updateMany({
    where: {
      id: initial.id,
      OR: [
        { reportBuildState: "PENDING" },
        { reportBuildState: "FAILED" },
        { reportBuildState: "RUNNING", reportBuildLeaseUntil: { lt: now } },
      ],
    },
    data: {
      reportBuildState: "RUNNING",
      reportBuildToken: token,
      reportBuildLeaseUntil: new Date(now.getTime() + LEASE_MS),
    },
  });
  if (acquired.count !== 1) {
    const current = await prisma.assessment.findUnique({
      where: { id: initial.id },
      include: acceptedReceiptInclude,
    });
    return { receipt: current ?? initial };
  }
  try {
    const current = await prisma.assessment.findUniqueOrThrow({
      where: { id: initial.id },
    });
    if (current.reportBuildToken !== token) return { receipt: initial };
    const effectiveConfig = await resolveEffectiveAiConfig();
    const audiences: Audience[] = ["PERSONAL", ...professionalAudience(current)];
    const pending = await Promise.all(
      audiences.map(async (audience) => {
        const latest = await prisma.assessment.findUniqueOrThrow({
          where: { id: current.id },
        });
        const remote =
          !evaluation.crisisFlag &&
          latest.reportBuildToken === token &&
          (await hasCurrentExternalPermission(latest, effectiveConfig));
        const options = remote
          ? {
              apiKey: effectiveConfig.apiKey,
              baseUrl: effectiveConfig.baseUrl,
              model: effectiveConfig.model,
              timeoutMs: effectiveConfig.timeoutMs,
              disableThinking: effectiveConfig.disableThinking,
            }
          : { apiKey: "" };
        const result =
          audience === "PERSONAL"
            ? await generateControlledDeepReport(evaluation, "PERSONAL", options)
            : await generateControlledDeepReport(evaluation, "TEACHER", {
                ...options,
                consentShareToTeacher: true,
                perspective: "COUNSELOR",
              });
        return { audience, result, remote };
      })
    );
    await prisma.$transaction(async (tx) => {
      const fresh = await tx.assessment.findUniqueOrThrow({
        where: { id: current.id },
      });
      if (fresh.reportBuildToken !== token) return;
      if (
        pending.some((item) => item.remote) &&
        (!fresh.consentAiProcessing ||
          !(await tx.consentRecord.findFirst({
            where: {
              assessmentId: fresh.id,
              userId: fresh.userId,
              recipientRole: "AI_PROCESSOR",
              granted: true,
              revokedAt: null,
            },
            select: { id: true },
          })))
      ) {
        await tx.assessment.update({
          where: { id: fresh.id },
          data: {
            reportBuildState: "PENDING",
            reportBuildToken: null,
            reportBuildLeaseUntil: null,
          },
        });
        return;
      }
      const stillVisible = new Set<Audience>([
        "PERSONAL",
        ...professionalAudience(fresh),
      ]);
      for (const { audience, result } of pending) {
        if (!stillVisible.has(audience)) continue;
        await tx.aiReport.create({
          data: reportData(fresh.id, audience, result),
        });
      }
      await tx.assessment.update({
        where: { id: fresh.id },
        data: {
          reportBuildState: "READY",
          reportBuildToken: null,
          reportBuildLeaseUntil: null,
        },
      });
    });
    const receipt = await prisma.assessment.findUniqueOrThrow({
      where: { id: initial.id },
      include: acceptedReceiptInclude,
    });
    return {
      receipt,
      engineFacts:
        receipt.reportBuildState === "READY"
          ? pending.find((item) => item.audience === "PERSONAL")?.result
              .engineFacts
          : undefined,
    };
  } catch {
    await prisma.assessment.updateMany({
      where: { id: initial.id, reportBuildToken: token },
      data: {
        reportBuildState: "FAILED",
        reportBuildToken: null,
        reportBuildLeaseUntil: null,
      },
    });
    const receipt = await prisma.assessment.findUnique({
      where: { id: initial.id },
      include: acceptedReceiptInclude,
    });
    return { receipt: receipt ?? initial };
  }
}
