import { getScaleDefinition } from "./scales";
import {
  AssessmentInputSchema,
  EngineEvaluationSchema,
  type AssessmentInput,
  type EngineEvaluation,
  type ExtraMetrics,
  type RiskLevel,
  type ScaleDefinition,
  type ScoreBand,
  type SubscaleScore,
  type TopHighItem,
  type ValidityFlag,
} from "./types";

export const ENGINE_VERSION = "1.5.0";
export const INCOMPLETE_SEVERITY_LABEL = "作答不完整，不作分段评估";

const RISK_PRIORITY: Readonly<Record<RiskLevel, number>> = {
  NONE: 0,
  LOW: 1,
  MEDIUM: 2,
  HIGH: 3,
  CRITICAL: 4,
};

function maxRisk(a: RiskLevel, b: RiskLevel): RiskLevel {
  return RISK_PRIORITY[a] >= RISK_PRIORITY[b] ? a : b;
}

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function matchBand(score: number, bands: readonly ScoreBand[]): ScoreBand {
  for (const band of bands) {
    if (score >= band.min && score <= band.max) {
      return band;
    }
  }
  if (score < bands[0].min) {
    return bands[0];
  }
  return bands[bands.length - 1];
}

/**
 * 校验作答明细：题号必须在 1..itemCount 内，且分值必须在对应题目的合法选项值集合中
 */
function parseAndValidateAnswers(
  scale: ScaleDefinition,
  rawAnswers: Record<string, number>
): { rawByIndex: Map<number, number>; scoredByIndex: Map<number, number> } {
  const itemByIndex = new Map(scale.items.map((item) => [item.index, item]));
  const rawByIndex = new Map<number, number>();
  const scoredByIndex = new Map<number, number>();

  for (const [key, rawValue] of Object.entries(rawAnswers)) {
    const index = Number(key);
    if (
      !Number.isInteger(index) ||
      String(index) !== key ||
      !itemByIndex.has(index)
    ) {
      throw new Error(`量表 ${scale.code} 存在无效题号: ${key}`);
    }

    const item = itemByIndex.get(index)!;
    const allowedOptions = item.options ?? scale.defaultOptions;
    const allowedValues = new Set(allowedOptions.map((opt) => opt.value));

    if (!allowedValues.has(rawValue)) {
      throw new Error(
        `量表 ${scale.code} 第 ${index} 题分值非法: ${rawValue}，允许值: [${Array.from(allowedValues).join(", ")}]`
      );
    }

    rawByIndex.set(index, rawValue);

    const scoredValue =
      item.reverse && scale.reverseBase !== undefined
        ? scale.reverseBase - rawValue
        : rawValue;
    scoredByIndex.set(index, scoredValue);
  }

  return { rawByIndex, scoredByIndex };
}

/**
 * 执行作答效度审计：
 * 1. INCOMPLETE：作答题数 < 总题数
 * 2. TOO_FAST：durationSec < itemCount * 1.5
 * 3. STRAIGHT_LINING：总题数 >= 7 且已答 >= 7 题中单一原始选项占比 >= 85%
 */
function auditValidity(
  scale: ScaleDefinition,
  rawByIndex: Map<number, number>,
  durationSec: number
): ValidityFlag[] {
  const flags: ValidityFlag[] = [];
  const answeredCount = rawByIndex.size;

  const asqRoutineSkip = scale.code === "ASQ" && !rawByIndex.has(5)
    && [1, 2, 3, 4].every((item) => rawByIndex.get(item) === 0);
  if (answeredCount < scale.itemCount && !asqRoutineSkip) {
    flags.push("INCOMPLETE");
  }

  if (durationSec < scale.itemCount * 1.5) {
    flags.push("TOO_FAST");
  }

  if (scale.itemCount >= 7 && answeredCount >= 7) {
    const frequency = new Map<number, number>();
    let maxCount = 0;
    for (const value of rawByIndex.values()) {
      const next = (frequency.get(value) ?? 0) + 1;
      frequency.set(value, next);
      if (next > maxCount) {
        maxCount = next;
      }
    }
    if (maxCount / answeredCount >= 0.85) {
      flags.push("STRAIGHT_LINING");
    }
  }

  return flags;
}

/**
 * 计算 PCL-5 的 DSM-5 四大症状簇阳性（单题 >= 2 分为阳性条目）
 */
function evaluatePcl5Clusters(
  scale: ScaleDefinition,
  scoredByIndex: Map<number, number>
): { subScores: SubscaleScore[]; allClustersPositive: boolean } {
  const requiredPositiveMap: Readonly<Record<string, number>> = {
    clusterB: 1,
    clusterC: 1,
    clusterD: 2,
    clusterE: 2,
  };

  const subScores: SubscaleScore[] = [];
  let allClustersPositive = true;

  for (const sub of scale.subscales ?? []) {
    let sum = 0;
    let positiveItemCount = 0;
    for (const idx of sub.itemIndices) {
      const val = scoredByIndex.get(idx);
      if (val !== undefined) {
        sum += val;
        if (val >= 2) {
          positiveItemCount += 1;
        }
      }
    }
    const threshold = requiredPositiveMap[sub.key] ?? 1;
    const positive = positiveItemCount >= threshold;
    if (!positive) {
      allClustersPositive = false;
    }

    subScores.push({
      key: sub.key,
      name: sub.name,
      score: sum,
      label: positive ? "簇阳性" : "未达簇阳性",
      riskLevel: positive ? "MEDIUM" : "NONE",
      positive,
      positiveItemCount,
    });
  }

  return { subScores, allClustersPositive };
}

/**
 * V1.5 确定性细粒度证据提取：本次作答得分/负荷最高的 2–4 道具体原题
 */
function extractTopHighItems(
  scale: ScaleDefinition,
  rawByIndex: Map<number, number>,
  scoredByIndex: Map<number, number>
): TopHighItem[] {
  const useRawAsRank =
    scale.isPositiveScale === true ||
    scale.isNonClinical === true ||
    scale.code === "ERQ";

  interface Candidate {
    itemId: number;
    prompt: string;
    rawScore: number;
    scoredScore: number;
    maxOption: number;
    normalized: number;
    isCrisis: boolean;
    reverse: boolean;
  }

  const candidates: Candidate[] = [];

  for (const item of scale.items) {
    // MDQ 第 14、15 题为共发确认与功能影响元题目，不混入 13 项核心症状原题证据
    if (scale.code === "MDQ" && (item.index === 14 || item.index === 15)) {
      continue;
    }
    const rawScore = rawByIndex.get(item.index);
    const scoredScore = scoredByIndex.get(item.index);
    if (rawScore === undefined || scoredScore === undefined) continue;

    const opts = item.options ?? scale.defaultOptions;
    const values = opts.map((o) => o.value);
    const minOption = Math.min(...values);
    const maxOption = Math.max(...values);
    const span = maxOption - minOption;
    const effectiveScore = useRawAsRank ? rawScore : scoredScore;
    const normalized = span > 0 ? (effectiveScore - minOption) / span : 0;

    if (normalized > 0) {
      candidates.push({
        itemId: item.index,
        prompt: item.prompt,
        rawScore,
        scoredScore,
        maxOption,
        normalized,
        isCrisis: item.isCrisisItem === true,
        reverse: item.reverse === true,
      });
    }
  }

  candidates.sort((a, b) => {
    if (b.normalized !== a.normalized) return b.normalized - a.normalized;
    if (a.isCrisis !== b.isCrisis) return a.isCrisis ? -1 : 1;
    if (b.scoredScore !== a.scoredScore) return b.scoredScore - a.scoredScore;
    if (b.rawScore !== a.rawScore) return b.rawScore - a.rawScore;
    return a.itemId - b.itemId;
  });

  return candidates.slice(0, 4).map((c) => ({
    itemId: c.itemId,
    prompt: c.prompt,
    rawScore: c.rawScore,
    maxOption: c.maxOption,
    ...(c.reverse ? { reverse: true } : {}),
    ...(c.reverse && !useRawAsRank ? { scoredScore: c.scoredScore } : {}),
  }));
}

/**
 * V1.5 确定性保护因素提取（Task 5C-R1 严格边界）：
 * 仅对确实测量正向资源、适应性调节或人格优势维度的量表提取保护因素；
 * 纯症状/困扰筛查量表得分较低不等于拥有现实社会支持，一律返回空数组，交由报告层提供条件性资源提示。
 */
function extractProtectiveFactors(
  scale: ScaleDefinition,
  totalScore: number | null,
  _riskLevel: RiskLevel,
  subScores: readonly SubscaleScore[]
): string[] {
  const factors: string[] = [];

  if (scale.code === "IPIP-50") {
    for (const sub of subScores) {
      if (sub.key === "neuroticism") {
        if (sub.score <= 2.4999) {
          factors.push("情绪稳定性（低神经质）");
        }
      } else if (sub.score >= 3.5001) {
        factors.push(`${sub.name}（高倾向）`);
      }
    }
    return factors.slice(0, 4);
  }

  if (scale.code === "ERQ") {
    const reappraisal = subScores.find((s) => s.key === "reappraisal");
    const suppression = subScores.find((s) => s.key === "suppression");
    if (reappraisal && reappraisal.score >= 4.5) {
      factors.push("认知重评");
    }
    if (suppression && suppression.score <= 3.5) {
      factors.push("情绪自然表达（低表达抑制）");
    }
    return factors.slice(0, 4);
  }

  if (scale.code === "MSPSS") {
    for (const sub of subScores) {
      if (sub.riskLevel === "NONE") {
        factors.push(sub.name);
      }
    }
    return factors.slice(0, 4);
  }

  if (scale.code === "RSES") {
    return totalScore !== null && totalScore >= 15
      ? ["自我价值感（正常/高自尊）"]
      : [];
  }

  if (scale.code === "WHO-5") {
    return totalScore !== null && totalScore >= 50
      ? ["主观身心活力与积极情绪"]
      : [];
  }

  if (scale.code === "SWLS") {
    return totalScore !== null && totalScore >= 21 ? ["整体生活满意度"] : [];
  }

  if (scale.code === "BRS") {
    return totalScore !== null && totalScore >= 3.0 ? ["心理韧性与复原力"] : [];
  }

  // 纯症状/困扰筛查量表（PHQ-9/GAD-7/DASS-21/SCL-90/CBI/ECR-12/OCI-R/SPIN/PCL-5/AUDIT/MDQ 等）
  // 低症状得分不直接等同于现实保护性支持资源，统一返回空数组。
  return [];
}

/**
 * 纯确定性心理量表计分、分级、效度审计、细粒度证据提取与危机拦截主引擎（V1.5）
 * 严禁引入或调用任何 LLM API。
 */
export function evaluateAssessment(input: AssessmentInput): EngineEvaluation {
  const parsedInput = AssessmentInputSchema.parse(input);
  const scale = getScaleDefinition(parsedInput.scaleCode);
  const { rawByIndex, scoredByIndex } = parseAndValidateAnswers(
    scale,
    parsedInput.answers
  );

  const answeredCount = rawByIndex.size;
  const validityFlags = auditValidity(scale, rawByIndex, parsedInput.durationSec);
  const isIncomplete = validityFlags.includes("INCOMPLETE");

  const triggeredRules: string[] = [];
  let crisisFlag = false;
  let riskLevel: RiskLevel = "NONE";
  let severityLabel = "正常";
  let totalScore: number | null = null;
  let rawTotalScore: number | null = null;
  let persistedTotalScore = 0;
  let subScores: SubscaleScore[] = [];
  let extraMetrics: ExtraMetrics = {};

  if (scale.code === "DASS-21") {
    // DASS-21 严格按分量表之和 × 2 计分，不合算总分
    totalScore = null;
    rawTotalScore = null;
    persistedTotalScore = 0;

    let highestRisk: RiskLevel = "NONE";
    const summaryParts: string[] = [];

    for (const sub of scale.subscales ?? []) {
      let rawSum = 0;
      for (const idx of sub.itemIndices) {
        rawSum += scoredByIndex.get(idx) ?? 0;
      }
      const scaled = rawSum * (sub.multiplier ?? 1);
      const band = matchBand(scaled, sub.bands!);
      highestRisk = maxRisk(highestRisk, band.riskLevel);
      summaryParts.push(`${sub.name}:${band.label}`);

      if (band.riskLevel === "MEDIUM" || band.riskLevel === "HIGH") {
        triggeredRules.push(`DASS21_${sub.key.toUpperCase()}_${band.riskLevel}`);
      }

      subScores.push({
        key: sub.key,
        name: sub.name,
        score: scaled,
        rawScore: rawSum,
        label: band.label,
        riskLevel: band.riskLevel,
      });
    }

    riskLevel = highestRisk;
    severityLabel = summaryParts.join(" / ");
  } else if (scale.code === "SCL-90") {
    // SCL-90：总分(90-450)、总均分、阳性项目数(>=2)、阳性症状均分、10因子均分
    let totalSum = 0;
    let positiveItemCount = 0;
    let negativeItemCount = 0;
    let positiveSum = 0;

    for (const val of scoredByIndex.values()) {
      totalSum += val;
      if (val >= 2) {
        positiveItemCount += 1;
        positiveSum += val;
      } else {
        negativeItemCount += 1;
      }
    }

    const globalSeverityIndex =
      answeredCount > 0 ? round2(totalSum / answeredCount) : 0;
    const positiveSymptomDistressIndex =
      positiveItemCount > 0 ? round2(positiveSum / positiveItemCount) : 0;

    rawTotalScore = totalSum;
    totalScore = totalSum;
    persistedTotalScore = totalSum;

    let factorsAbove2Count = 0;
    let factorsAbove3Count = 0;
    let highestFactorRisk: RiskLevel = "NONE";

    subScores = (scale.subscales ?? []).map((sub) => {
      let subSum = 0;
      let subAnswered = 0;
      let subPosCount = 0;
      for (const idx of sub.itemIndices) {
        const val = scoredByIndex.get(idx);
        if (val !== undefined) {
          subSum += val;
          subAnswered += 1;
          if (val >= 2) subPosCount += 1;
        }
      }
      const mean = subAnswered > 0 ? round2(subSum / subAnswered) : 0;
      const band = matchBand(mean, sub.bands!);
      if (mean >= 2) factorsAbove2Count += 1;
      if (mean >= 3) factorsAbove3Count += 1;
      highestFactorRisk = maxRisk(highestFactorRisk, band.riskLevel);

      return {
        key: sub.key,
        name: sub.name,
        score: mean,
        rawScore: subSum,
        label: band.label,
        riskLevel: band.riskLevel,
        positive: mean >= 2,
        positiveItemCount: subPosCount,
      };
    });

    const totalBand = matchBand(totalSum, scale.bands!);
    riskLevel = maxRisk(totalBand.riskLevel, highestFactorRisk);
    if (positiveItemCount >= 43) {
      riskLevel = maxRisk(riskLevel, "MEDIUM");
    }

    if (totalSum >= 160) triggeredRules.push("SCL90_TOTAL_GTE_160");
    if (positiveItemCount >= 43) triggeredRules.push("SCL90_POSITIVE_ITEMS_GTE_43");
    if (factorsAbove2Count > 0) triggeredRules.push("SCL90_FACTOR_GTE_2");
    if (factorsAbove3Count > 0) triggeredRules.push("SCL90_FACTOR_GTE_3");

    if (factorsAbove3Count > 0 && totalBand.riskLevel !== "HIGH") {
      severityLabel = "综合症状明显偏高（存在因子均分≥3）";
    } else if (
      (factorsAbove2Count > 0 || positiveItemCount >= 43) &&
      (totalBand.riskLevel === "NONE" || totalBand.riskLevel === "LOW")
    ) {
      severityLabel = "存在需关注因子或阳性项偏多（建议进一步评估）";
    } else {
      severityLabel = totalBand.label;
    }

    extraMetrics = {
      globalSeverityIndex,
      positiveItemCount,
      negativeItemCount,
      positiveSymptomDistressIndex,
      factorsAbove2Count,
      factorsAbove3Count,
    };
  } else if (scale.code === "IPIP-50") {
    // 大五人格：非临床评估，严禁打临床风险标签，仅输出低/中/高倾向定位
    totalScore = null;
    rawTotalScore = null;
    persistedTotalScore = 0;

    let dominantName = "";
    let dominantScore = -1;

    subScores = (scale.subscales ?? []).map((sub) => {
      let subSum = 0;
      let subAnswered = 0;
      for (const idx of sub.itemIndices) {
        const val = scoredByIndex.get(idx);
        if (val !== undefined) {
          subSum += val;
          subAnswered += 1;
        }
      }
      const mean = subAnswered > 0 ? round2(subSum / subAnswered) : 0;
      const band = matchBand(mean, sub.bands!);
      if (mean > dominantScore) {
        dominantScore = mean;
        dominantName = sub.name;
      }
      return {
        key: sub.key,
        name: sub.name,
        score: mean,
        rawScore: subSum,
        label: band.label,
        riskLevel: "NONE",
      };
    });

    riskLevel = "NONE";
    severityLabel = `人格倾向定位（${subScores.map((s) => `${s.name}:${s.label}`).join(" / ")}）`;
    extraMetrics = {
      isNonClinical: true,
      dominantTrait: dominantName,
    };
  } else if (scale.code === "CBI") {
    // 哥本哈根倦怠量表：0/25/50/75/100，三维度均分（≥50 倦怠倾向，≥75 高度倦怠）
    let totalSum = 0;
    for (const val of scoredByIndex.values()) {
      totalSum += val;
    }
    const meanTotal = answeredCount > 0 ? round2(totalSum / answeredCount) : 0;
    rawTotalScore = totalSum;
    totalScore = meanTotal;
    persistedTotalScore = meanTotal;

    let burnoutDimensionsGte50 = 0;
    let burnoutDimensionsGte75 = 0;
    let highestSubRisk: RiskLevel = "NONE";

    subScores = (scale.subscales ?? []).map((sub) => {
      let subSum = 0;
      let subAnswered = 0;
      for (const idx of sub.itemIndices) {
        const val = scoredByIndex.get(idx);
        if (val !== undefined) {
          subSum += val;
          subAnswered += 1;
        }
      }
      const mean = subAnswered > 0 ? round2(subSum / subAnswered) : 0;
      const band = matchBand(mean, sub.bands!);
      if (mean >= 50) burnoutDimensionsGte50 += 1;
      if (mean >= 75) burnoutDimensionsGte75 += 1;
      highestSubRisk = maxRisk(highestSubRisk, band.riskLevel);

      return {
        key: sub.key,
        name: sub.name,
        score: mean,
        rawScore: subSum,
        label: band.label,
        riskLevel: band.riskLevel,
      };
    });

    const totalBand = matchBand(meanTotal, scale.bands!);
    riskLevel = maxRisk(totalBand.riskLevel, highestSubRisk);

    if (burnoutDimensionsGte50 > 0 || meanTotal >= 50) {
      triggeredRules.push("CBI_BURNOUT_GTE_50");
    }
    if (burnoutDimensionsGte75 > 0 || meanTotal >= 75) {
      triggeredRules.push("CBI_HIGH_BURNOUT_GTE_75");
    }

    if (burnoutDimensionsGte75 > 0 && totalBand.riskLevel !== "HIGH") {
      severityLabel = "高度倦怠（存在维度均分≥75）";
    } else if (
      burnoutDimensionsGte50 > 0 &&
      (totalBand.riskLevel === "NONE" || totalBand.riskLevel === "LOW")
    ) {
      severityLabel = "倦怠倾向（存在维度均分≥50）";
    } else {
      severityLabel = totalBand.label;
    }

    extraMetrics = {
      burnoutDimensionsGte50,
      burnoutDimensionsGte75,
    };
  } else if (scale.code === "ASRS-v1.1") {
    // WHO ASRS-v1.1 Part A：前 6 题达标数（题1-3 >= 2，题4-6 >= 3）>= 4 提示筛查阳性
    let sum = 0;
    let asrsPositiveCount = 0;
    for (let idx = 1; idx <= 6; idx++) {
      const val = scoredByIndex.get(idx);
      if (val !== undefined) {
        sum += val;
        const threshold = idx <= 3 ? 2 : 3;
        if (val >= threshold) {
          asrsPositiveCount += 1;
        }
      }
    }

    const asrsScreenPositive = asrsPositiveCount >= 4;
    rawTotalScore = sum;
    totalScore = sum;
    persistedTotalScore = sum;

    if (asrsScreenPositive) {
      triggeredRules.push("ASRS_SCREEN_POSITIVE_GTE_4");
      if (asrsPositiveCount === 6 && sum >= 20) {
        riskLevel = "HIGH";
        severityLabel = "ASRS 筛查阳性（6/6 项达标，建议专业评估）";
      } else {
        riskLevel = "MEDIUM";
        severityLabel = `ASRS 筛查阳性（${asrsPositiveCount}/6 项达标，建议进一步专业评估）`;
      }
    } else if (asrsPositiveCount >= 2 || sum >= 8) {
      riskLevel = "LOW";
      severityLabel = "轻度注意力分散体验（未达筛查阳性线）";
    } else {
      riskLevel = "NONE";
      severityLabel = "未见明显注意力筛查线索";
    }

    extraMetrics = {
      asrsPositiveCount,
      asrsScreenPositive,
      asrsThreshold: 4,
    };
  } else if (scale.code === "MDQ") {
    // MDQ 经典阳性三条件：1-13题“是”>=7 + 第14题共发=1 + 第15题影响>=2
    let mdqSymptomCount = 0;
    for (let idx = 1; idx <= 13; idx++) {
      mdqSymptomCount += scoredByIndex.get(idx) ?? 0;
    }
    const mdqCoOccurrence = rawByIndex.get(14) === 1;
    const mdqImpairmentLevel = rawByIndex.get(15) ?? 0;
    const mdqScreenPositive =
      mdqSymptomCount >= 7 && mdqCoOccurrence && mdqImpairmentLevel >= 2;

    rawTotalScore = mdqSymptomCount;
    totalScore = mdqSymptomCount;
    persistedTotalScore = mdqSymptomCount;

    const impairmentLabels = ["没有问题", "轻微问题", "中度问题", "严重问题"];

    subScores = [
      {
        key: "coreSymptoms",
        name: "核心高涨体验项数（0-13）",
        score: mdqSymptomCount,
        rawScore: mdqSymptomCount,
        label: mdqSymptomCount >= 7 ? "达到 ≥7 项" : "未达 7 项",
        riskLevel:
          mdqSymptomCount >= 7
            ? "MEDIUM"
            : mdqSymptomCount >= 4
              ? "LOW"
              : "NONE",
        positive: mdqSymptomCount >= 7,
      },
      {
        key: "impairment",
        name: "功能影响程度（0-3）",
        score: mdqImpairmentLevel,
        rawScore: mdqImpairmentLevel,
        label: impairmentLabels[mdqImpairmentLevel] ?? "未知",
        riskLevel:
          mdqImpairmentLevel >= 2
            ? "MEDIUM"
            : mdqImpairmentLevel === 1
              ? "LOW"
              : "NONE",
        positive: mdqImpairmentLevel >= 2,
      },
    ];

    if (mdqScreenPositive) {
      riskLevel = "HIGH";
      severityLabel = "MDQ 双相初筛阳性（建议精神科面诊评估）";
      triggeredRules.push("MDQ_POSITIVE_SCREEN");
    } else if (mdqSymptomCount >= 7) {
      riskLevel = "MEDIUM";
      severityLabel = "多项情绪高涨体验（未完全满足阳性三条件，建议观察）";
      triggeredRules.push("MDQ_SYMPTOMS_GTE_7");
    } else if (mdqSymptomCount >= 4) {
      riskLevel = "LOW";
      severityLabel = "少量情绪波动体验（初筛阴性）";
    } else {
      riskLevel = "NONE";
      severityLabel = "未见明显双相初筛线索";
    }

    extraMetrics = {
      mdqSymptomCount,
      mdqCoOccurrence,
      mdqImpairmentLevel,
      mdqScreenPositive,
    };
  } else if (scale.code === "ERQ" || scale.code === "ECR-12") {
    // 双维度均分量表（不合算总分）
    totalScore = null;
    rawTotalScore = null;
    persistedTotalScore = 0;

    let highestRisk: RiskLevel = "NONE";
    const summaryParts: string[] = [];

    subScores = (scale.subscales ?? []).map((sub) => {
      let subSum = 0;
      let subAnswered = 0;
      for (const idx of sub.itemIndices) {
        const val = scoredByIndex.get(idx);
        if (val !== undefined) {
          subSum += val;
          subAnswered += 1;
        }
      }
      const mean = subAnswered > 0 ? round2(subSum / subAnswered) : 0;
      const band = matchBand(mean, sub.bands!);
      highestRisk = maxRisk(highestRisk, band.riskLevel);
      summaryParts.push(`${sub.name}:${band.label}`);

      if (scale.code === "ERQ" && sub.key === "suppression" && mean >= 5) {
        triggeredRules.push("ERQ_HIGH_SUPPRESSION_GTE_5");
      }
      if (scale.code === "ECR-12" && sub.key === "attachmentAnxiety" && mean >= 4.5) {
        triggeredRules.push("ECR12_HIGH_ANXIETY");
      }
      if (scale.code === "ECR-12" && sub.key === "attachmentAvoidance" && mean >= 4.5) {
        triggeredRules.push("ECR12_HIGH_AVOIDANCE");
      }

      return {
        key: sub.key,
        name: sub.name,
        score: mean,
        rawScore: subSum,
        label: band.label,
        riskLevel: band.riskLevel,
      };
    });

    riskLevel = highestRisk;
    severityLabel = summaryParts.join(" / ");
  } else if (scale.code === "BRS") {
    // BRS：第 2,4,6 题反向计分，计算 6 题均分（1–5）
    let totalSum = 0;
    for (const val of scoredByIndex.values()) {
      totalSum += val;
    }
    const meanTotal = answeredCount > 0 ? round2(totalSum / answeredCount) : 0;
    rawTotalScore = totalSum;
    totalScore = meanTotal;
    persistedTotalScore = meanTotal;

    const band = matchBand(meanTotal, scale.bands!);
    riskLevel = band.riskLevel;
    severityLabel = band.label;

    if (meanTotal < 3.0 && answeredCount > 0) {
      triggeredRules.push("BRS_LOW_RESILIENCE_LT_3");
    }
  } else if (scale.code === "PCL-5") {
    let sum = 0;
    for (const val of scoredByIndex.values()) {
      sum += val;
    }
    rawTotalScore = sum;
    totalScore = sum;
    persistedTotalScore = sum;

    const clusterResult = evaluatePcl5Clusters(scale, scoredByIndex);
    subScores = clusterResult.subScores;

    const baseBand = matchBand(sum, scale.bands!);
    riskLevel = baseBand.riskLevel;
    severityLabel = baseBand.label;

    if (sum >= 31) {
      triggeredRules.push("PCL5_CUTOFF_GTE_31");
    }
    if (clusterResult.allClustersPositive) {
      triggeredRules.push("PCL5_DSM5_CLUSTERS_POSITIVE");
    }

    if (sum >= 45 || (sum >= 31 && clusterResult.allClustersPositive)) {
      riskLevel = "HIGH";
      if (sum < 45) {
        severityLabel = "创伤应激高风险（总分≥31且四簇均阳性）";
      }
    } else if (sum >= 31 || clusterResult.allClustersPositive) {
      riskLevel = maxRisk(riskLevel, "MEDIUM");
      if (sum < 31 && clusterResult.allClustersPositive) {
        severityLabel = "DSM-5 四簇症状均阳性（建议进一步评估）";
      }
    }

    extraMetrics = {
      allClustersPositive: clusterResult.allClustersPositive,
    };
  } else if (scale.code === "MSPSS") {
    let totalSum = 0;
    for (const val of scoredByIndex.values()) {
      totalSum += val;
    }
    const meanTotal = answeredCount > 0 ? round2(totalSum / answeredCount) : 0;
    rawTotalScore = totalSum;
    totalScore = meanTotal;
    persistedTotalScore = meanTotal;

    const band = matchBand(meanTotal, scale.bands!);
    riskLevel = band.riskLevel;
    severityLabel = band.label;

    if (meanTotal < 3.0 && answeredCount > 0) {
      triggeredRules.push("MSPSS_LOW_SUPPORT_LT_3");
    }

    subScores = (scale.subscales ?? []).map((sub) => {
      let subSum = 0;
      let subAnswered = 0;
      for (const idx of sub.itemIndices) {
        const val = scoredByIndex.get(idx);
        if (val !== undefined) {
          subSum += val;
          subAnswered += 1;
        }
      }
      const subMean = subAnswered > 0 ? round2(subSum / subAnswered) : 0;
      const subBand = matchBand(subMean, scale.bands!);
      return {
        key: sub.key,
        name: sub.name,
        score: subMean,
        rawScore: subSum,
        label: subBand.label,
        riskLevel: subBand.riskLevel,
      };
    });
  } else {
    // 常规求和/乘数/反向/特殊分值量表：
    // PHQ-9, GAD-7, K10, PHQ-15, AIS, RSES, WHO-5, SWLS, AUDIT, GPS-9, SPIN, ULS-8, OCI-R
    let rawSum = 0;
    for (const val of scoredByIndex.values()) {
      rawSum += val;
    }
    const multiplier = scale.totalMultiplier ?? 1;
    const computedTotal = rawSum * multiplier;

    rawTotalScore = rawSum;
    totalScore = computedTotal;
    persistedTotalScore = computedTotal;

    const band = matchBand(computedTotal, scale.bands!);
    riskLevel = band.riskLevel;
    severityLabel = band.label;

    if (scale.subscales && scale.subscales.length > 0) {
      subScores = scale.subscales.map((sub) => {
        let subSum = 0;
        let subAnswered = 0;
        for (const idx of sub.itemIndices) {
          const val = scoredByIndex.get(idx);
          if (val !== undefined) {
            subSum += val;
            subAnswered += 1;
          }
        }
        const computedSub =
          sub.aggregation === "mean"
            ? subAnswered > 0
              ? round2(subSum / subAnswered)
              : 0
            : subSum * (sub.multiplier ?? 1);
        const subBand = sub.bands ? matchBand(computedSub, sub.bands) : null;
        return {
          key: sub.key,
          name: sub.name,
          score: computedSub,
          rawScore: subSum,
          label: subBand ? subBand.label : `${computedSub} 分`,
          riskLevel: subBand ? subBand.riskLevel : "NONE",
        };
      });
    }

    if (scale.code === "WHO-5") {
      subScores = [
        {
          key: "who5Percentage",
          name: "身心健康指数（0-100）",
          score: computedTotal,
          rawScore: rawSum,
          label: band.label,
          riskLevel: band.riskLevel,
        },
      ];
    }

    // 确定性临界触发规则记录
    if (scale.code === "PHQ-9" && computedTotal >= 10) {
      triggeredRules.push("PHQ9_CUTOFF_GTE_10");
    }
    if (scale.code === "GAD-7" && computedTotal >= 10) {
      triggeredRules.push("GAD7_CUTOFF_GTE_10");
    }
    if (scale.code === "K10") {
      if (computedTotal >= 20) triggeredRules.push("K10_CUTOFF_GTE_20");
      if (computedTotal >= 30) triggeredRules.push("K10_SEVERE_GTE_30");
    }
    if (scale.code === "PHQ-15" && computedTotal >= 10) {
      triggeredRules.push("PHQ15_CUTOFF_GTE_10");
    }
    if (scale.code === "AIS" && computedTotal >= 6) {
      triggeredRules.push("AIS_INSOMNIA_CUTOFF_GTE_6");
    }
    if (scale.code === "RSES" && computedTotal < 15 && answeredCount > 0) {
      triggeredRules.push("RSES_LOW_SELF_ESTEEM_LT_15");
    }
    if (scale.code === "WHO-5" && computedTotal < 50 && answeredCount > 0) {
      triggeredRules.push("WHO5_LOW_WELLBEING_LT_50");
    }
    if (scale.code === "AUDIT") {
      if (computedTotal >= 8) triggeredRules.push("AUDIT_HAZARDOUS_GTE_8");
      if (computedTotal >= 20) triggeredRules.push("AUDIT_POSSIBLE_DEPENDENCE_GTE_20");
    }
    if (scale.code === "GPS-9") {
      if (computedTotal >= 30) triggeredRules.push("GPS9_MODERATE_GTE_30");
      if (computedTotal >= 37) triggeredRules.push("GPS9_HIGH_GTE_37");
    }
    if (scale.code === "SPIN") {
      if (computedTotal >= 19) triggeredRules.push("SPIN_MILD_GTE_19");
      if (computedTotal >= 31) triggeredRules.push("SPIN_MODERATE_GTE_31");
      if (computedTotal >= 41) triggeredRules.push("SPIN_SEVERE_GTE_41");
      extraMetrics = {
        severityTier:
          computedTotal >= 41
            ? "SEVERE"
            : computedTotal >= 31
              ? "MODERATE"
              : computedTotal >= 19
                ? "MILD"
                : "NONE",
      };
    }
    if (scale.code === "ULS-8") {
      if (computedTotal >= 21) triggeredRules.push("ULS8_MODERATE_GTE_21");
      if (computedTotal >= 26) triggeredRules.push("ULS8_HIGH_GTE_26");
    }
    if (scale.code === "OCI-R") {
      if (computedTotal >= 21) triggeredRules.push("OCIR_CUTOFF_GTE_21");
      extraMetrics = {
        cutoffGte21: computedTotal >= 21,
      };
    }
    if (scale.code === "ASQ") {
      const asqAcutePositive = rawByIndex.get(5) === 1;
      extraMetrics = {
        asqPositiveCount: computedTotal,
        asqAcutePositive,
        asqScreenPositive: computedTotal >= 1,
      };
    }
    if (scale.code === "SAS-SV") {
      if (computedTotal >= 31) triggeredRules.push("SASSV_OVERUSE_GTE_31");
      if (computedTotal >= 41) triggeredRules.push("SASSV_HIGH_GTE_41");
      extraMetrics = {
        aboveMaleCutoff31: computedTotal >= 31,
        aboveFemaleCutoff33: computedTotal >= 33,
      };
    }
    if (scale.code === "SCOFF") {
      if (computedTotal >= 2) triggeredRules.push("SCOFF_POSITIVE_GTE_2");
      if (computedTotal >= 3) triggeredRules.push("SCOFF_HIGH_RISK_GTE_3");
      extraMetrics = {
        scoffPositive: computedTotal >= 2,
      };
    }
  }

  // 最高优先级确定性危机拦截规则（即使未答完也不得跳过：PHQ-9 第9题>=1、SCL-90 第15题>=2、ASQ 任一题>=1）
  for (const rule of scale.crisisRules ?? []) {
    if (rule.itemIndex !== undefined && rule.thresholdGte !== undefined) {
      const val = rawByIndex.get(rule.itemIndex);
      if (val !== undefined && val >= rule.thresholdGte) {
        crisisFlag = true;
        riskLevel = "CRITICAL";
        triggeredRules.push(rule.code);
      }
    }
  }

  let topHighItems = extractTopHighItems(scale, rawByIndex, scoredByIndex);
  let protectiveFactors = extractProtectiveFactors(
    scale,
    totalScore,
    riskLevel,
    subScores
  );

  if (crisisFlag) {
    severityLabel = isIncomplete
      ? `${INCOMPLETE_SEVERITY_LABEL}（触发危机拦截）`
      : `${severityLabel}（触发危机拦截）`;
  } else if (isIncomplete) {
    // P0-1 止损规则：未触发危机的不完整答卷，严禁输出正式临床分段、分值与证据，防止假阴性误导
    totalScore = null;
    rawTotalScore = null;
    persistedTotalScore = 0;
    subScores = [];
    riskLevel = "NONE";
    triggeredRules.length = 0;
    topHighItems = [];
    protectiveFactors = [];
    extraMetrics = {};
    severityLabel = INCOMPLETE_SEVERITY_LABEL;
  }

  return EngineEvaluationSchema.parse({
    scaleCode: scale.code,
    totalScore,
    persistedTotalScore,
    rawTotalScore,
    severityLabel,
    riskLevel,
    crisisFlag,
    triggeredRules: Array.from(new Set(triggeredRules)),
    validityFlags,
    answeredCount,
    itemCount: scale.itemCount,
    subScores,
    topHighItems,
    protectiveFactors,
    extraMetrics,
    engineVersion: ENGINE_VERSION,
  });
}
