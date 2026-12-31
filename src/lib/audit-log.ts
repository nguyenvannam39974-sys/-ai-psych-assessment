import { prisma } from "@/lib/db";

export type AuditOutcome = "ALLOWED" | "DENIED";

export interface RecordAuditLogInput {
  actorId: string;
  actorRole: "COUNSELOR" | "TEACHER" | "CLIENT" | "SYSTEM";
  actorName: string;
  action: string;
  targetType:
    | "CLIENT_CASE"
    | "ASSESSMENT"
    | "COUNSELOR_NOTE"
    | "CRISIS_LOG"
    | "CASE_EXPORT"
    | "CASE_HANDOVER"
    | "CASE_COLLABORATOR"
    | "CONSENT"
    | "AUTH"
    | "AI_PROVIDER_CONFIG";
  targetId: string;
  outcome: AuditOutcome;
  reason?: string;
  /** 仅允许脱敏结构化元数据，严禁传入原始答卷、笔记正文或个人敏感信息 */
  meta?: Record<string, string | number | boolean | null | undefined>;
}

const FORBIDDEN_META_KEYS = new Set([
  "answers",
  "answersJson",
  "rawResponseItems",
  "content",
  "noteContent",
  "report",
  "contentJson",
  "passcode",
  "password",
  "apiKey",
]);

function sanitizeAuditMeta(
  meta?: Record<string, string | number | boolean | null | undefined>
): string | null {
  if (!meta) return null;
  const safe: Record<string, string | number | boolean | null> = {};
  for (const [k, v] of Object.entries(meta)) {
    if (FORBIDDEN_META_KEYS.has(k) || v === undefined) continue;
    if (typeof v === "string") {
      // 限制长度，杜绝长文本意外进入审计表
      safe[k] = v.slice(0, 120);
    } else {
      safe[k] = v;
    }
  }
  return Object.keys(safe).length > 0 ? JSON.stringify(safe) : null;
}

/**
 * 写入操作审计日志（P0-01）：
 * 保留操作人、角色、对象、动作、结果与时间；严禁复制原始答卷或自由文本简记。
 */
export async function recordAuditLog(input: RecordAuditLogInput): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        actorId: input.actorId,
        actorRole: input.actorRole,
        actorName: input.actorName.slice(0, 60),
        action: input.action,
        targetType: input.targetType,
        targetId: input.targetId,
        outcome: input.outcome,
        reason: input.reason ? input.reason.slice(0, 200) : null,
        metaJson: sanitizeAuditMeta(input.meta),
      },
    });
  } catch {
    // 审计表写入失败不阻断危机等主保护链路，但测试与正常运行时应保证表存在
  }
}
