import { NextResponse } from "next/server";
import { resolveLocalCounselorSession } from "@/lib/counselor-auth";

/**
 * GET /api/counselor/auth
 * 本地单机免登录模式：返回本地心理咨询师工作台身份信息
 */
export async function GET() {
  const session = await resolveLocalCounselorSession();

  return NextResponse.json({
    authenticated: true,
    workbenchReady: true,
    counselor: {
      id: session.counselorId,
      code: session.counselorCode,
      name: session.counselorName,
      practiceName: session.practiceName,
    },
  });
}
