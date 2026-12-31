import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { recordAuditLog } from "@/lib/audit-log";

/**
 * DELETE /api/personal/assessments/[id]?anonymousToken=...
 * 受测者凭本人 anonymousToken 删除本人提交的测评记录及其关联报告与授权记录
 */
export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const { searchParams } = new URL(request.url);
  const anonymousToken =
    searchParams.get("anonymousToken")?.trim() ||
    request.headers.get("x-anonymous-token")?.trim() ||
    "";

  if (anonymousToken.length < 4) {
    return NextResponse.json(
      { error: "UNAUTHORIZED", message: "缺少有效的匿名身份令牌" },
      { status: 401 }
    );
  }

  const user = await prisma.user.findUnique({
    where: { anonymousToken },
    select: { id: true },
  });
  if (!user) {
    return NextResponse.json(
      { error: "FORBIDDEN", message: "无权删除该测评记录" },
      { status: 403 }
    );
  }

  const assessment = await prisma.assessment.findUnique({
    where: { id },
    select: { id: true, userId: true, scaleCode: true },
  });
  if (!assessment) {
    return NextResponse.json(
      { error: "NOT_FOUND", message: "未找到对应的测评记录" },
      { status: 404 }
    );
  }
  if (assessment.userId !== user.id) {
    return NextResponse.json(
      { error: "FORBIDDEN", message: "仅可删除本人提交的测评记录" },
      { status: 403 }
    );
  }

  await prisma.$transaction(async (tx) => {
    await tx.aiReport.deleteMany({ where: { assessmentId: id } });
    await tx.consentRecord.deleteMany({ where: { assessmentId: id } });
    await tx.counselorNote.updateMany({
      where: { assessmentId: id, restrictedAt: null },
      data: { restrictedAt: new Date() },
    });
    await tx.assessment.delete({ where: { id } });
  });

  await recordAuditLog({
    actorId: user.id,
    actorRole: "CLIENT",
    actorName: "受测者（本人）",
    action: "DELETE_PERSONAL_ASSESSMENT",
    targetType: "ASSESSMENT",
    targetId: id,
    outcome: "ALLOWED",
    meta: { scaleCode: assessment.scaleCode },
  });

  return NextResponse.json({
    deleted: true,
    assessmentId: id,
  });
}
