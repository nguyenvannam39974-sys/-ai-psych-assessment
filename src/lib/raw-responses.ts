import type { ScaleDefinition } from "@/engine";

/**
 * 教师端「原始答卷逐题明细」单题数据结构（基于落库 answersJson 与可信 SCALE_REGISTRY 确定性组装）
 */
export interface RawResponseItem {
  itemId: number;
  prompt: string;
  rawScore: number | null;
  optionLabel: string | null;
  reverse: boolean;
  scoredScore: number | null;
  factorName: string | null;
  isHighItem: boolean;
  isCrisisItem: boolean;
}

/**
 * 确定性组装原始答卷 1..N 逐题明细：
 * - 原题干、选项中文文案、反向计分标记与所属维度均严格取自可信 SCALE_REGISTRY；
 * - isHighItem 严格对齐确定性引擎 topHighItems；
 * - isCrisisItem 仅当该题处于危机规则定义且实际作答达到危机门槛时标记为 true。
 */
export function buildRawResponseItems(
  scale: ScaleDefinition,
  answers: Record<string, number>,
  topHighItemIds: ReadonlySet<number>
): RawResponseItem[] {
  // 题号 -> 所属维度名称（优先 subscale.itemIndices，其次 item.subscaleKey）
  const factorByItem = new Map<number, string>();
  const factorByKey = new Map<string, string>();
  for (const sub of scale.subscales ?? []) {
    factorByKey.set(sub.key, sub.name);
    for (const idx of sub.itemIndices) {
      if (!factorByItem.has(idx)) {
        factorByItem.set(idx, sub.name);
      }
    }
  }

  // 题号 -> 危机触发最小阈值（严格取自 scale.crisisRules）
  const crisisThresholdByItem = new Map<number, number>();
  for (const rule of scale.crisisRules ?? []) {
    if (
      typeof rule.itemIndex === "number" &&
      typeof rule.thresholdGte === "number"
    ) {
      const prev = crisisThresholdByItem.get(rule.itemIndex);
      if (prev === undefined || rule.thresholdGte < prev) {
        crisisThresholdByItem.set(rule.itemIndex, rule.thresholdGte);
      }
    }
  }

  return scale.items.map((item) => {
    const rawCandidate = answers[String(item.index)];
    const rawScore =
      typeof rawCandidate === "number" && Number.isFinite(rawCandidate)
        ? rawCandidate
        : null;

    const opts = item.options ?? scale.defaultOptions;
    const matchedOpt =
      rawScore !== null ? opts.find((o) => o.value === rawScore) : undefined;
    const optionLabel = matchedOpt?.label ?? null;

    const reverse = item.reverse === true;
    const scoredScore =
      rawScore === null
        ? null
        : reverse && scale.reverseBase !== undefined
          ? scale.reverseBase - rawScore
          : rawScore;

    const factorName =
      factorByItem.get(item.index) ??
      (item.subscaleKey ? (factorByKey.get(item.subscaleKey) ?? null) : null);

    const threshold = crisisThresholdByItem.get(item.index);
    const isCrisisItem =
      rawScore !== null &&
      threshold !== undefined &&
      rawScore >= threshold;

    return {
      itemId: item.index,
      prompt: item.prompt,
      rawScore,
      optionLabel,
      reverse,
      scoredScore,
      factorName,
      isHighItem: topHighItemIds.has(item.index),
      isCrisisItem,
    };
  });
}
