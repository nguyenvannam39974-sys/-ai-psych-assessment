import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireCounselorSession } from "@/lib/counselor-auth";
import {
  checkCounselorCaseAccess,
  hasActiveCounselorConsent,
} from "@/lib/access-control";
import { recordAuditLog } from "@/lib/audit-log";
import { buildClinicalAssessmentDetailResponse } from "@/lib/clinical-assessment-detail";

/**
 * GET /api/counselor/assessments/[id]?includeRaw=1|0
 * 咨询师查看单次测评完整 V1.5 深度报告与原始逐题答卷（未授权或已撤回一律 403）
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireCounselorSession(request);
  if (auth.unauthorizedResponse) return auth.unauthorizedResponse;

  const { id } = await context.params;
  const { searchParams } = new URL(request.url);
  const includeRaw = searchParams.get("includeRaw") !== "0";

  const assessment = await prisma.assessment.findUnique({
    where: { id },
    select: {
      id: true,
      clientCaseId: true,
      consentShareToTeacher: true,
      consentScope: true,
      consentRevokedAt: true,
      isMinorUnder14: true,
      guardianConsentConfirmed: true,
    },
  });

  if (!assessment) {
    return NextResponse.json(
      { error: "NOT_FOUND", message: "未找到对应的测评记录" },
      { status: 404 }
    );
  }

  if (assessment.clientCaseId) {
    const access = await checkCounselorCaseAccess(
      auth.session,
      assessment.clientCaseId,
      "VIEW_ASSESSMENT"
    );
    if (access.errorResponse) return access.errorResponse;
  }

  if (!assessment.clientCaseId || !hasActiveCounselorConsent(assessment)) {
    await recordAuditLog({
      actorId: auth.session.counselorId,
      actorRole: "COUNSELOR",
      actorName: auth.session.counselorName,
      action: "VIEW_ASSESSMENT",
      targetType: "ASSESSMENT",
      targetId: id,
      outcome: "DENIED",
      reason: assessment.consentRevokedAt
        ? "CONSENT_REVOKED"
        : "CONSENT_REQUIRED",
    });
    return NextResponse.json(
      {
        error: "CONSENT_REQUIRED",
        message: assessment.consentRevokedAt
          ? "来访者已撤回本次测评的共享授权（403）"
          : "来访者未授权心理咨询师查看本次测评详情（403）",
      },
      { status: 403 }
    );
  }

  return buildClinicalAssessmentDetailResponse(id, {
    includeRaw,
    authorizedCaseId: assessment.clientCaseId,
  });
}

/**
 * POST /api/counselor/assessments/[id]
 * 咨询师审阅确认单次 AI 辅助报告纳入正式卷宗
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireCounselorSession(request);
  if (auth.unauthorizedResponse) return auth.unauthorizedResponse;

  const { id } = await context.params;
  const assessment = await prisma.assessment.findUnique({
    where: { id },
    select: {
      id: true,
      clientCaseId: true,
      consentShareToTeacher: true,
      consentScope: true,
      consentRevokedAt: true,
      isMinorUnder14: true,
      guardianConsentConfirmed: true,
      aiReports: {
        where: { audience: { in: ["COUNSELOR", "TEACHER"] } },
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { id: true },
      },
    },
  });

  if (!assessment) {
    return NextResponse.json(
      { error: "NOT_FOUND", message: "未找到对应的测评记录" },
      { status: 404 }
    );
  }

  if (assessment.clientCaseId) {
    const access = await checkCounselorCaseAccess(
      auth.session,
      assessment.clientCaseId,
      "REVIEW_REPORT"
    );
    if (access.errorResponse) return access.errorResponse;
  }

  if (!assessment.clientCaseId || !hasActiveCounselorConsent(assessment)) {
    return NextResponse.json(
      {
        error: "CONSENT_REQUIRED",
        message: "未获得有效共享授权或授权已撤回（403）",
      },
      { status: 403 }
    );
  }

  const targetReport = assessment.aiReports[0];
  if (!targetReport) {
    return NextResponse.json(
      {
        error: "REPORT_NOT_FOUND",
        message: "当前测评暂无可审阅确认的辅助报告",
      },
      { status: 404 }
    );
  }

  const reviewedAt = new Date();
  await prisma.aiReport.update({
    where: { id: targetReport.id },
    data: {
      reviewedById: auth.session.counselorId,
      reviewedAt,
    },
  });

  await recordAuditLog({
    actorId: auth.session.counselorId,
    actorRole: "COUNSELOR",
    actorName: auth.session.counselorName,
    action: "REVIEW_REPORT_CONFIRM",
    targetType: "ASSESSMENT",
    targetId: id,
    outcome: "ALLOWED",
    meta: { aiReportId: targetReport.id },
  });

  return NextResponse.json({
    reviewed: true,
    aiReportId: targetReport.id,
    reviewedById: auth.session.counselorId,
    reviewedByName: auth.session.counselorName,
    reviewedAt: reviewedAt.toISOString(),
  });
}
