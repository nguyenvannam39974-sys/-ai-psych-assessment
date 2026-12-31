import type { ScaleItemStatesMetadata } from "@/lib/asq-protocol";

/**
 * 量表作答确定性辅助函数：幂等事件号生成、漏题完整性核验与自动跳题防重入
 */

/**
 * 生成跨断网/重试幂等去重用的事件唯一标识（eventUid）
 */
export function createAssessmentEventUid(scaleCode: string): string {
  const rand =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().slice(0, 12)
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  return `EVT-${scaleCode.replace(/[^A-Z0-9]/gi, "")}-${rand}`;
}

/**
 * 提交前完整性校验，按升序返回所有未作答题号（1..itemCount）
 * 注：对 ASQ 若前 4 题全部明确选 0=否，第 5 题允许跳过不强制补答；显式拒答（REFUSED）不视为漏答。
 */
export function getMissingQuestionIndices(
  itemCount: number,
  answers: Record<string, number>,
  options?: {
    scaleCode?: string;
    itemStates?: Partial<ScaleItemStatesMetadata> | null;
  }
): number[] {
  const missing: number[] = [];
  const isAsqAllQ1ToQ4No =
    options?.scaleCode === "ASQ" &&
    [1, 2, 3, 4].every((idx) => answers[String(idx)] === 0);

  for (let idx = 1; idx <= itemCount; idx++) {
    if (isAsqAllQ1ToQ4No && idx === 5) continue;
    const key = String(idx);
    const val = answers[key];
    const explicit = options?.itemStates?.items?.[key];
    if (explicit === "REFUSED" || explicit === "SKIPPED") continue;
    if (typeof val !== "number" || !Number.isFinite(val)) {
      missing.push(idx);
    }
  }
  return missing;
}

/**
 * 基于当前题号快照计算自动跳题的目标索引，避免并发重复推进
 */
export function computeAutoAdvanceTarget(
  currentIndex: number,
  itemCount: number
): number {
  return Math.min(Math.max(0, itemCount - 1), currentIndex + 1);
}
