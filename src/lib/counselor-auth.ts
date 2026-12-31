import type { NextResponse } from "next/server";
import { prisma } from "@/lib/db";

export interface CounselorSession {
  counselorId: string;
  counselorCode: string;
  counselorName: string;
  practiceName: string;
}

/**
 * 本地单机部署免登录咨询师会话：
 * 优先复用本地数据库中已有的咨询师记录，若为空白新库则自动初始化默认本地咨询师身份。
 */
export async function resolveLocalCounselorSession(): Promise<CounselorSession> {
  const displayName =
    process.env.COUNSELOR_DISPLAY_NAME?.trim() || "本地心理咨询师";
  const practiceName =
    process.env.COUNSELOR_PRACTICE_NAME?.trim() || "本地心理咨询工作区";

  const existing = await prisma.user.findFirst({
    where: { role: "COUNSELOR" },
    orderBy: { createdAt: "asc" },
  });

  const counselor =
    existing ??
    (await prisma.user.create({
      data: {
        role: "COUNSELOR",
        name: displayName,
        studentNo: "LOCAL-COUNSELOR",
        anonymousToken: "counselor-local-default",
        schoolName: practiceName,
      },
    }));

  return {
    counselorId: counselor.id,
    counselorCode: counselor.studentNo || "LOCAL-COUNSELOR",
    counselorName: counselor.name || displayName,
    practiceName: counselor.schoolName || practiceName,
  };
}

export async function requireCounselorSession(
  _request?: Request
): Promise<{ session: CounselorSession; unauthorizedResponse: NextResponse | null }> {
  const session = await resolveLocalCounselorSession();
  return { session, unauthorizedResponse: null };
}
