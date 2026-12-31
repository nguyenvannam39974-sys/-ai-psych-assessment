import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { ScaleCodeSchema } from "@/engine";
import { prisma } from "@/lib/db";
import { requireCounselorSession } from "@/lib/counselor-auth";
import { checkCounselorCaseAccess } from "@/lib/access-control";
import {
  detectSensitivePii,
  getPiiViolationMessage,
} from "@/lib/counselor-cases";

const CreateCasePacketSchema = z.object({
  scaleCodes: z.array(ScaleCodeSchema).min(1, "请至少选择 1 套量表").max(5, "单个施测包最多选择 5 套量表"),
  sessionTag: z.string().trim().max(40, "测量节点标签最长 40 字").optional(),
  title: z.string().trim().max(100, "施测包标题最长 100 字").optional(),
});

function generatePacketAccessCode(): string {
  const rand = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `CASE-${rand}`;
}

/**
 * POST /api/counselor/cases/[id]/packets
 * 为指定来访者档案一键创建 1–5 套内置量表的施测包（复用 Batch + mode: "CASE_PRETEST" + clientCaseId + sessionTag），
 * 返回专属链接 /assess/packet/[batchCode]。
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

  const parsed = CreateCasePacketSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "VALIDATION_ERROR",
        message: "施测包参数不符合要求（须勾选 1–5 套内置量表）",
        details: parsed.error.flatten(),
      },
      { status: 400 }
    );
  }

  const access = await checkCounselorCaseAccess(auth.session, id, "CREATE_PACKET");
  if (access.errorResponse) return access.errorResponse;
  const clientCase = access.clientCase!;

  if (clientCase.status === "ARCHIVED") {
    return NextResponse.json(
      {
        error: "CASE_ARCHIVED",
        message: "该个案已结案归档，请先点击「重新激活」后再发起新的施测包。",
      },
      { status: 409 }
    );
  }

  const uniqueScales = Array.from(new Set(parsed.data.scaleCodes));
  if (uniqueScales.length < 1 || uniqueScales.length > 5) {
    return NextResponse.json(
      {
        error: "INVALID_SCALE_COUNT",
        message: "单个施测包须包含 1 至 5 套内置量表。",
      },
      { status: 400 }
    );
  }

  const sessionTag = parsed.data.sessionTag?.trim() || "阶段测评";
  const tagPii = detectSensitivePii(sessionTag);
  if (tagPii) {
    return NextResponse.json(
      {
        error: "PII_DETECTED",
        message: getPiiViolationMessage("测量节点标签", tagPii),
      },
      { status: 400 }
    );
  }

  const rawTitle = parsed.data.title?.trim() || "";
  if (rawTitle) {
    const titlePii = detectSensitivePii(rawTitle);
    if (titlePii) {
      return NextResponse.json(
        {
          error: "PII_DETECTED",
          message: getPiiViolationMessage("施测包标题", titlePii),
        },
        { status: 400 }
      );
    }
  }

  const resolvedTitle = rawTitle || `${clientCase.caseCode} · ${sessionTag}`;
  const accessCode = generatePacketAccessCode();
  const scaleCodesSerialized = JSON.stringify(uniqueScales);
  const singleScaleCode = uniqueScales.length === 1 ? uniqueScales[0]! : null;

  const batch = await prisma.batch.create({
    data: {
      title: resolvedTitle,
      schoolName: auth.session.practiceName || "心理咨询专业工作台",
      term: null,
      targetScope: "个体咨询施测",
      mode: "CASE_PRETEST",
      scaleCodesJson: scaleCodesSerialized,
      scaleCodes: scaleCodesSerialized,
      scaleCode: singleScaleCode,
      caseRef: clientCase.caseCode,
      clientCaseId: clientCase.id,
      sessionTag,
      accessCode,
      status: "ACTIVE",
      startsAt: new Date(),
      creatorId: auth.session.counselorId,
    },
  });

  // 触达档案更新时间，便于总览按最近活动展示
  await prisma.clientCase.update({
    where: { id: clientCase.id },
    data: { updatedAt: new Date() },
  });

  const packetLink = `/assess/packet/${encodeURIComponent(batch.accessCode)}`;

  return NextResponse.json(
    {
      packet: {
        id: batch.id,
        title: batch.title,
        accessCode: batch.accessCode,
        mode: batch.mode,
        clientCaseId: clientCase.id,
        caseCode: clientCase.caseCode,
        sessionTag: batch.sessionTag,
        scaleCodes: uniqueScales,
        status: batch.status,
        packetLink,
        createdAt: batch.createdAt.toISOString(),
      },
    },
    { status: 201 }
  );
}
