import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireCounselorSession } from "@/lib/counselor-auth";
import { checkCounselorCaseAccess, COUNSELOR_SHARE_WHERE, VISIBLE_COUNSELOR_NOTE_WHERE } from "@/lib/access-control";
import {
  detectSensitivePii,
  getPiiViolationMessage,
} from "@/lib/counselor-cases";

const CreateCounselorNoteSchema = z.object({
  content: z
    .string()
    .trim()
    .min(1, "会谈简记内容不能为空")
    .max(1000, "会谈简记最多 1000 字"),
  assessmentId: z.string().trim().min(4).max(64).nullable().optional(),
  sessionTag: z.string().trim().max(40, "测量节点标签最长 40 字").nullable().optional(),
});

/**
 * GET /api/counselor/cases/[id]/notes
 * 查询指定脱敏来访者档案的历次会谈简记（按时间倒序）
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireCounselorSession(request);
  if (auth.unauthorizedResponse) return auth.unauthorizedResponse;

  const { id } = await context.params;
  const access = await checkCounselorCaseAccess(auth.session, id, "READ_NOTES");
  if (access.errorResponse) return access.errorResponse;

  const notes = await prisma.counselorNote.findMany({
    where: { clientCaseId: id, ...VISIBLE_COUNSELOR_NOTE_WHERE },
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
  });

  return NextResponse.json({
    count: notes.length,
    notes: notes.map((n) => ({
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
    })),
  });
}

/**
 * POST /api/counselor/cases/[id]/notes
 * 新增脱敏会谈简记：
 * - 401 鉴权
 * - 409 已结案归档（ARCHIVED）只读状态拒绝新增
 * - 400 严格拦截身份证号/手机号 PII 与超过 1000 字内容
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireCounselorSession(request);
  if (auth.unauthorizedResponse) return auth.unauthorizedResponse;

  const { id } = await context.params;
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: "INVALID_JSON", message: "请求体必须为合法 JSON" },
      { status: 400 }
    );
  }

  const parsed = CreateCounselorNoteSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "VALIDATION_ERROR",
        message: "会谈简记格式或长度不符合规范（1–1000 字）",
        details: parsed.error.flatten(),
      },
      { status: 400 }
    );
  }

  const access = await checkCounselorCaseAccess(auth.session, id, "WRITE_NOTE");
  if (access.errorResponse) return access.errorResponse;
  const clientCase = access.clientCase!;

  if (clientCase.status === "ARCHIVED") {
    return NextResponse.json(
      {
        error: "CASE_ARCHIVED",
        message: "该个案已结案归档处于只读状态，请先重新激活后再新增会谈简记。",
      },
      { status: 409 }
    );
  }

  // 严格 PII 拦截：严禁出现身份证号或手机号
  const contentPii = detectSensitivePii(parsed.data.content);
  if (contentPii) {
    return NextResponse.json(
      {
        error: "PII_DETECTED",
        message: getPiiViolationMessage("会谈简记正文", contentPii),
      },
      { status: 400 }
    );
  }

  const rawSessionTag = parsed.data.sessionTag?.trim() || null;
  if (rawSessionTag) {
    const tagPii = detectSensitivePii(rawSessionTag);
    if (tagPii) {
      return NextResponse.json(
        {
          error: "PII_DETECTED",
          message: getPiiViolationMessage("测量节点标签", tagPii),
        },
        { status: 400 }
      );
    }
  }

  let resolvedAssessmentId: string | null = null;
  let resolvedSessionTag: string | null = rawSessionTag;
  if (parsed.data.assessmentId) {
    const assessment = await prisma.assessment.findFirst({
      where: {
        id: parsed.data.assessmentId,
        clientCaseId: id,
        ...COUNSELOR_SHARE_WHERE,
      },
      select: { id: true, sessionTag: true },
    });
    if (!assessment) {
      return NextResponse.json(
        {
          error: "ASSESSMENT_NOT_FOUND",
          message: "所选关联测评不属于该档案或未获得共享授权。",
        },
        { status: 400 }
      );
    }
    resolvedAssessmentId = assessment.id;
    if (!resolvedSessionTag && assessment.sessionTag) {
      resolvedSessionTag = assessment.sessionTag;
    }
  }

  const created = await prisma.counselorNote.create({
    data: {
      clientCaseId: id,
      assessmentId: resolvedAssessmentId,
      sessionTag: resolvedSessionTag,
      authorId: auth.session.counselorId,
      authorName: auth.session.counselorName,
      content: parsed.data.content,
    },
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
  });

  await prisma.clientCase.update({
    where: { id },
    data: { updatedAt: new Date() },
  });

  return NextResponse.json(
    {
      note: {
        id: created.id,
        clientCaseId: created.clientCaseId,
        assessmentId: created.assessmentId,
        sessionTag: created.sessionTag ?? created.assessment?.sessionTag ?? null,
        authorId: created.authorId ?? null,
        authorName: created.authorName ?? null,
        content: created.content,
        createdAt: created.createdAt.toISOString(),
        assessment: created.assessment
          ? {
              id: created.assessment.id,
              scaleCode: created.assessment.scaleCode,
              sessionTag: created.assessment.sessionTag ?? null,
              submittedAt: (
                created.assessment.submittedAt ?? created.assessment.createdAt
              ).toISOString(),
            }
          : null,
      },
    },
    { status: 201 }
  );
}
