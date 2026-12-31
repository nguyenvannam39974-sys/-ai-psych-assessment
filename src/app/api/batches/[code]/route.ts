import { NextResponse } from "next/server";
import { ScaleCodeSchema, getScaleDefinition } from "@/engine";
import { prisma } from "@/lib/db";
import { parseBatchScaleCodes } from "@/lib/counselor-cases";

const GENERIC_PUBLIC_SESSION_TAGS = new Set([
  "T0 初诊前测",
  "T1 第3次会谈复测",
  "T2 第6次会谈复测",
  "T1 阶段复测",
  "T1 复测",
  "T0 症状全景评估",
  "人格与人际专题",
  "阶段测评",
  "阶段性随访",
  "结案评估",
]);

function sanitizePublicSessionTag(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (GENERIC_PUBLIC_SESSION_TAGS.has(trimmed)) return trimmed;
  if (
    trimmed.length <= 12 &&
    /^[A-Za-z0-9\u4e00-\u9fa5 _-]{1,12}$/.test(trimmed)
  ) {
    return trimmed;
  }
  return "阶段测评";
}

/**
 * GET /api/batches/[code]?anonymousToken=...
 * 获取施测组合包元数据与当前受测者本人的完成进度（绝不泄露他人作答记录）
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ code: string }> }
) {
  const { code } = await context.params;
  const accessCode = decodeURIComponent(code ?? "").trim();
  if (!accessCode) {
    return NextResponse.json(
      { error: "INVALID_CODE", message: "施测包口令码不能为空" },
      { status: 400 }
    );
  }

  const batch = await prisma.batch.findUnique({
    where: { accessCode },
    select: {
      id: true,
      title: true,
      schoolName: true,
      mode: true,
      caseRef: true,
      clientCaseId: true,
      sessionTag: true,
      scaleCodesJson: true,
      scaleCodes: true,
      scaleCode: true,
      accessCode: true,
      status: true,
    },
  });

  if (!batch) {
    return NextResponse.json(
      { error: "BATCH_NOT_FOUND", message: "未找到对应的施测组合包" },
      { status: 404 }
    );
  }

  const codes = parseBatchScaleCodes(batch);
  const scales = codes
    .map((c) => {
      const parsed = ScaleCodeSchema.safeParse(c);
      if (!parsed.success) return null;
      const def = getScaleDefinition(parsed.data);
      const estimatedSec = Math.max(60, def.itemCount * 10);
      return {
        code: def.code,
        name: def.name,
        shortName: def.shortName,
        description: def.description,
        itemCount: def.itemCount,
        estimatedMinutes: Math.max(1, Math.ceil(estimatedSec / 60)),
      };
    })
    .filter((s): s is NonNullable<typeof s> => s !== null);

  const { searchParams } = new URL(request.url);
  const anonymousToken = searchParams.get("anonymousToken")?.trim() || "";
  const completedScales: Array<{
    scaleCode: string;
    assessmentId: string;
    submittedAt: string;
  }> = [];

  if (anonymousToken.length >= 4) {
    const user = await prisma.user.findUnique({
      where: { anonymousToken },
      select: { id: true },
    });
    if (user) {
      const myAssessments = await prisma.assessment.findMany({
        where: {
          batchId: batch.id,
          userId: user.id,
        },
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          scaleCode: true,
          submittedAt: true,
          createdAt: true,
        },
      });
      const seen = new Set<string>();
      for (const a of myAssessments) {
        if (!seen.has(a.scaleCode)) {
          seen.add(a.scaleCode);
          completedScales.push({
            scaleCode: a.scaleCode,
            assessmentId: a.id,
            submittedAt: (a.submittedAt ?? a.createdAt).toISOString(),
          });
        }
      }
    }
  }

  return NextResponse.json({
    batch: {
      accessCode: batch.accessCode,
      title: batch.clientCaseId ? "个体心理咨询前测组合包" : batch.title,
      schoolName: batch.schoolName,
      mode: batch.mode,
      isCounselorPacket: Boolean(batch.clientCaseId),
      caseRef: batch.caseRef ?? null,
      sessionTag: sanitizePublicSessionTag(batch.sessionTag),
      status: batch.status,
      scaleCount: scales.length,
      totalEstimatedMinutes: scales.reduce(
        (acc, s) => acc + s.estimatedMinutes,
        0
      ),
      scales,
    },
    completedScales,
  });
}
