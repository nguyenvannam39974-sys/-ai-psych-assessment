import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { recordAuditLog } from "@/lib/audit-log";

const RevokeConsentSchema = z.object({
  anonymousToken: z.string().trim().min(4).max(128),
  assessmentId: z.string().trim().min(4).max(64).optional(),
  recipientRole: z
    .enum(["COUNSELOR", "AI_PROCESSOR", "ALL"])
    .optional()
    .default("ALL"),
});

/**
 * POST /api/consents/revoke
 * 受测者行使知情同意撤回权：立即撤回对咨询师或外部 AI 处理的授权，并自动隐藏关联会谈简记
 */
export async function POST(request: Request) {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: "INVALID_JSON", message: "请求体必须为合法 JSON" },
      { status: 400 }
    );
  }

  const parsed = RevokeConsentSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "VALIDATION_ERROR", message: "撤回授权参数不符合规范" },
      { status: 400 }
    );
  }

  const { anonymousToken, assessmentId, recipientRole } = parsed.data;
  const user = await prisma.user.findUnique({
    where: { anonymousToken },
    select: { id: true },
  });
  if (!user) {
    return NextResponse.json(
      { error: "NOT_FOUND", message: "未找到对应的受测者记录" },
      { status: 404 }
    );
  }

  const now = new Date();
  const targetIds = await prisma.$transaction(async (tx) => {
    const rows = await tx.assessment.findMany({
      where: { userId: user.id, ...(assessmentId ? { id: assessmentId } : {}) },
      select: {
        id: true,
        consentRevokedAt: true,
        consentShareToTeacher: true,
        consentAiProcessing: true,
      },
    });
    for (const row of rows) {
      await tx.consentRecord.updateMany({
        where: {
          assessmentId: row.id,
          userId: user.id,
          granted: true,
          revokedAt: null,
          ...(recipientRole === "ALL" ? {} : { recipientRole }),
        },
        data: { granted: false, revokedAt: now },
      });

      if (recipientRole === "ALL" || recipientRole === "AI_PROCESSOR") {
        if (row.consentAiProcessing) {
          await tx.assessment.update({
            where: { id: row.id },
            data: { consentAiProcessing: false },
          });
        }
        if (recipientRole === "AI_PROCESSOR") continue;
      }

      if (row.consentShareToTeacher && !row.consentRevokedAt) {
        await tx.assessment.update({
          where: { id: row.id },
          data: {
            consentScope: "NONE",
            consentShareToTeacher: false,
            consentRevokedAt: now,
          },
        });
      }
      await tx.counselorNote.updateMany({
        where: { assessmentId: row.id, restrictedAt: null },
        data: { restrictedAt: now },
      });
    }
    return rows.map((row) => row.id);
  });

  if (!targetIds.length) {
    return NextResponse.json(
      { error: "ASSESSMENT_NOT_FOUND", message: "未找到属于您的可撤回测评记录" },
      { status: 404 }
    );
  }

  await recordAuditLog({
    actorId: user.id,
    actorRole: "CLIENT",
    actorName: "受测者（本人）",
    action: "REVOKE_CONSENT",
    targetType: "CONSENT",
    targetId: assessmentId ?? user.id,
    outcome: "ALLOWED",
    meta: { recipientRole, affectedCount: targetIds.length },
  });

  return NextResponse.json({
    revoked: true,
    recipientRole,
    affectedAssessmentIds: targetIds,
    revokedAt: now.toISOString(),
  });
}
