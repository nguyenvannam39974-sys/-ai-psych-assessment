import type { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import type { CounselorSession } from "@/lib/counselor-auth";
import { recordAuditLog } from "@/lib/audit-log";

export type CaseAccessAction =
  | "VIEW_CASE"
  | "EDIT_CASE"
  | "CREATE_PACKET"
  | "READ_NOTES"
  | "WRITE_NOTE"
  | "EXPORT_CASE"
  | "VIEW_ASSESSMENT"
  | "REVIEW_REPORT";

type ShareFacts = {
  consentShareToTeacher: boolean;
  consentScope?: string | null;
  consentRevokedAt?: Date | null;
  isMinorUnder14?: boolean;
  guardianConsentConfirmed?: boolean;
};

export function hasActiveCounselorConsent(a: ShareFacts): boolean {
  const validGuardian = !a.isMinorUnder14 || a.guardianConsentConfirmed === true;
  return (
    a.consentShareToTeacher &&
    !a.consentRevokedAt &&
    validGuardian &&
    ["COUNSELOR", "BOTH", "LEGACY"].includes(a.consentScope ?? "COUNSELOR")
  );
}

export const COUNSELOR_SHARE_WHERE: Prisma.AssessmentWhereInput = {
  consentShareToTeacher: true,
  consentRevokedAt: null,
  consentScope: { in: ["COUNSELOR", "BOTH", "LEGACY"] },
  OR: [{ isMinorUnder14: false }, { guardianConsentConfirmed: true }],
};

export const VISIBLE_COUNSELOR_NOTE_WHERE: Prisma.CounselorNoteWhereInput = {
  restrictedAt: null,
  OR: [{ assessmentId: null }, { assessment: { is: COUNSELOR_SHARE_WHERE } }],
};

export interface CaseAccessCheckResult {
  allowed: boolean;
  clientCase: {
    id: string;
    caseCode: string;
    status: string;
    ownerCounselorId: string | null;
    organizationName: string | null;
  } | null;
  errorResponse: NextResponse | null;
}

/**
 * 本地咨询师个案存在性与操作审计守卫
 */
export async function checkCounselorCaseAccess(
  session: CounselorSession,
  clientCaseId: string,
  action: CaseAccessAction,
  options?: { skipAuditOnAllow?: boolean }
): Promise<CaseAccessCheckResult> {
  const clientCase = await prisma.clientCase.findUnique({
    where: { id: clientCaseId },
    select: {
      id: true,
      caseCode: true,
      status: true,
      ownerCounselorId: true,
      organizationName: true,
    },
  });

  if (!clientCase) {
    return {
      allowed: false,
      clientCase: null,
      errorResponse: NextResponse.json(
        { error: "NOT_FOUND", message: "未找到对应的来访者档案" },
        { status: 404 }
      ),
    };
  }

  if (!options?.skipAuditOnAllow) {
    await recordAuditLog({
      actorId: session.counselorId,
      actorRole: "COUNSELOR",
      actorName: session.counselorName,
      action,
      targetType: "CLIENT_CASE",
      targetId: clientCase.id,
      outcome: "ALLOWED",
      meta: { caseCode: clientCase.caseCode },
    });
  }

  return {
    allowed: true,
    clientCase,
    errorResponse: null,
  };
}
