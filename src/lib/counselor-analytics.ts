import {
  ScaleCodeSchema,
  getScaleDefinition,
  type ScaleCode,
  type SubscaleScore,
} from "@/engine";
import {
  getScaleMetadata,
  type ScaleInterpretationCategory,
} from "@/engine/scale-registry-metadata";
import { hasActiveCounselorConsent } from "@/lib/access-control";
import { storedScoreProvenance, usesCurrentScoreProvenance, UNVERIFIED_VERSION, UNVERIFIED_UNIT } from "@/lib/score-provenance";
import { buildRawResponseItems } from "@/lib/raw-responses";
import {
  TREND_METRICS_BY_SCALE,
  getScaleTotalRange,
  getSubscaleRange,
} from "@/lib/scale-metrics";
import { mapRiskLevelToBadge } from "@/components/clinical/RiskAndValidityBadges";
import { RISK_RANK, parseValidityFlags } from "@/lib/counselor-cases";

/**
 * 临床变化方向分类：
 * - SYMPTOM：症状/困扰量表，分值下降=朝有利方向变化，分值上升=朝不利方向波动
 * - POSITIVE：正向资源/保护性量表（WHO-5 / SWLS / RSES / MSPSS / BRS），分值上升=资源增强，分值下降=资源减弱
 * - NON_CLINICAL：非临床人格/风格/依恋量表（IPIP-50 / ERQ / ECR-12），仅标示维度变动，不做临床改善/恶化定性
 */
export type ScaleClinicalDirection = "SYMPTOM" | "POSITIVE" | "NON_CLINICAL";

const NON_CLINICAL_TRAJECTORY_SCALES = new Set<ScaleCode>([
  "IPIP-50",
  "ERQ",
  "ECR-12",
]);

const POSITIVE_TRAJECTORY_SCALES = new Set<ScaleCode>([
  "WHO-5",
  "SWLS",
  "RSES",
  "MSPSS",
  "BRS",
]);

export const TREND_DISCLAIMER =
  "以上为基于历次分值的客观观察事实与参考线位置，未计算经本土常模验证的可靠变化指数（RCI），非临床疗效定论，须由心理咨询师结合会谈综合判断。";

/**
 * 向后兼容的内部趋势分桶代码（不作为临床疗效或统计学显著性结论直接宣称）
 */
export type TrendStatusCode =
  | "SIGNIFICANT_IMPROVEMENT"
  | "MILD_IMPROVEMENT"
  | "STABLE"
  | "WORSENED"
  | "DIMENSION_SHIFT"
  | "SINGLE_BASELINE"
  | "INCOMPARABLE";

/**
 * P1 去疗效化、去伪显著化的临床客观展示标签：
 * 严禁在无适用 RCI 参数依据时直接宣称“显著改善/显著恶化/疗效达成”。
 */
export const TREND_STATUS_LABELS: Readonly<Record<TrendStatusCode, string>> = {
  SIGNIFICANT_IMPROVEMENT: "分值朝有利方向明显变动（观察事实，待会谈核实）",
  MILD_IMPROVEMENT: "分值朝有利方向小幅变动（观察事实）",
  STABLE: "分值波动较小（观察事实）",
  WORSENED: "分值朝不利方向波动或风险抬升（需会谈核实）",
  DIMENSION_SHIFT: "维度变动",
  SINGLE_BASELINE: "仅单次基线",
  INCOMPARABLE: "计分版本或单位未核实，不能直接比较",
};

export type CutoffTransitionCode =
  | "CROSSED_BELOW_CUTOFF"
  | "CROSSED_ABOVE_CUTOFF"
  | "STAYED_ABOVE_CUTOFF"
  | "STAYED_BELOW_CUTOFF"
  | "NO_CUTOFF";

export interface RciAssessmentInfo {
  status: "NOT_AVAILABLE_PENDING_NORM";
  canComputeRci: false;
  publishedMcidNote: string | null;
  note: string;
}

export interface ComparableSegment {
  segmentIndex: number;
  scaleVersion: string;
  scoreUnit: string;
  pointCount: number;
  firstAssessmentId: string;
  latestAssessmentId: string;
  firstScore: number | null;
  latestScore: number | null;
  delta: number | null;
}

export interface ComparabilityReport {
  comparable: boolean;
  displayUnit: string;
  rawUnit: string;
  warnings: string[];
  segments: ComparableSegment[];
}

export interface PriorityRiskAlert {
  hasAlert: boolean;
  reasons: string[];
  latestCrisisFlag: boolean;
  hasIncompleteCrisisSignal: boolean;
  newOrElevatedRiskItems: Array<{
    itemId: number;
    prompt: string;
    prevScore: number | null;
    currScore: number;
  }>;
}

export interface AnalyticsAssessmentInput {
  id: string;
  scaleCode: string;
  scaleVersion?: string | null;
  scoreUnit?: string | null;
  rawSumScore?: number | null;
  totalScore: number;
  subScoresJson: string | null;
  answersJson: string;
  riskLevel: string;
  crisisFlag: boolean;
  validityFlagsJson: string;
  consentShareToTeacher: boolean;
  consentScope?: string | null;
  consentRevokedAt?: Date | null;
  isMinorUnder14?: boolean;
  guardianConsentConfirmed?:boolean;
  sessionTag: string | null;
  submittedAt: Date | null;
  createdAt: Date;
}

export interface TrajectoryFactorMeta {
  key: string;
  name: string;
  min: number;
  max: number;
  clinicalCutoff: number | null;
}

export interface TrajectoryPoint {
  assessmentId: string;
  createdAt: string;
  sessionTag: string | null;
  scaleVersion: string;
  scoreUnit: string;
  totalScore: number | null;
  /** 如 WHO-5 等换算量表的显式原始总分（0–25），与换算分（0–100）并列呈现、严禁混减 */
  rawSumScore: number | null;
  factorScores: Record<string, number>;
  riskLevel: string;
  riskBadge: "URGENT" | "WATCH" | "NORMAL";
  crisisFlag: boolean;
  validityFlags: string[];
}

export interface FactorChangeSummary {
  key: string;
  name: string;
  firstScore: number;
  latestScore: number;
  delta: number | null;
  changePercent: number | null;
  observationFact: string;
  trendStatus: TrendStatusCode;
  trendLabel: string;
}

export interface ScaleChangeSummary {
  count: number;
  firstAssessmentId: string;
  latestAssessmentId: string;
  firstDate: string;
  latestDate: string;
  firstScore: number | null;
  latestScore: number | null;
  firstRawSumScore: number | null;
  latestRawSumScore: number | null;
  delta: number | null;
  changePercent: number | null;
  /** 第一层：纯客观分数变化观察事实（无疗效推论） */
  observationFact: string;
  /** 第二层：临界参考值跨越状态 */
  cutoffTransition: CutoffTransitionCode;
  cutoffTransitionLabel: string;
  /** 第三层：可靠变化指数（RCI）门控说明（严禁伪造参数） */
  rciAssessment: RciAssessmentInfo;
  /** 第四层：版本/单位可比性与分段报告 */
  comparability: ComparabilityReport;
  /** 风险优先警示：即便总分下降，若出现新危机信号或风险条目抬升，独立最高优先提示 */
  priorityRiskAlert: PriorityRiskAlert;
  /** 面向咨询师的综合客观专业标签（风险优先 > 不可比提示 > 客观变化） */
  clinicalLabel: string;
  trendStatus: TrendStatusCode;
  trendLabel: string;
  trendDisclaimer: string;
  factorSummaries: FactorChangeSummary[];
}

export interface ScaleTrajectory {
  scaleCode: ScaleCode;
  scaleName: string;
  scaleShortName: string;
  direction: ScaleClinicalDirection;
  interpretationCategory: ScaleInterpretationCategory;
  hasTotalScore: boolean;
  totalRange: { min: number; max: number } | null;
  clinicalCutoff: number | null;
  displayUnit: string;
  rawUnit: string;
  factors: TrajectoryFactorMeta[];
  points: TrajectoryPoint[];
  summary: ScaleChangeSummary;
}

export interface LatestScaleSnapshot {
  scaleCode: ScaleCode;
  scaleName: string;
  scaleShortName: string;
  direction: ScaleClinicalDirection;
  interpretationCategory: ScaleInterpretationCategory;
  hasTotalScore: boolean;
  assessmentId: string;
  sessionTag: string | null;
  assessedAt: string;
  totalScore: number | null;
  rawSumScore: number | null;
  displayUnit: string;
  clinicalCutoff: number | null;
  topFactorText: string | null;
  riskLevel: string;
  riskBadge: "URGENT" | "WATCH" | "NORMAL";
  crisisFlag: boolean;
  hasPriorityRiskAlert: boolean;
  validityFlags: string[];
  measurementCount: number;
  observationFact: string;
  clinicalLabel: string;
  trendStatus: TrendStatusCode;
  trendLabel: string;
}

export type ItemChangeDirection = "IMPROVED" | "WORSENED" | "UNCHANGED";

export interface ItemDiffRow {
  itemId: number;
  prompt: string;
  factorName: string | null;
  reverse: boolean;
  prevRawScore: number | null;
  prevOptionLabel: string | null;
  prevScoredScore: number | null;
  currRawScore: number | null;
  currOptionLabel: string | null;
  currScoredScore: number | null;
  rawDelta: number | null;
  scoredDelta: number | null;
  changeDirection: ItemChangeDirection;
  /** 非临床量表（IPIP-50 / ERQ / ECR-12）仅标记是否发生作答变动 */
  nonClinicalChanged: boolean;
  isCrisisItem: boolean;
  isPersistentHighOrCrisis: boolean;
}

export interface ItemDiffResult {
  scaleCode: ScaleCode;
  scaleName: string;
  direction: ScaleClinicalDirection;
  prevAssessmentId: string;
  currAssessmentId: string;
  prevSessionTag: string | null;
  currSessionTag: string | null;
  prevDate: string;
  currDate: string;
  items: ItemDiffRow[];
  improvedCount: number;
  worsenedCount: number;
  unchangedCount: number;
  topImprovedItems: ItemDiffRow[];
  worsenedItems: ItemDiffRow[];
  persistentHighOrCrisisItems: ItemDiffRow[];
}

export interface ExcludedRiskEventSummary {
  assessmentId: string;
  scaleCode: string;
  sessionTag: string | null;
  assessedAt: string;
  reason: string;
}

export interface CaseAnalyticsResult {
  totalAuthorizedCount: number;
  includedValidCount: number;
  excludedIncompleteCount: number;
  /** P0-03 / P1：被排除出常规趋势统计（如 INCOMPLETE）但触发了危机信号的独立风险列表，确保绝不漏检 */
  excludedIncompleteCrisisEvents: ExcludedRiskEventSummary[];
  /** 全局高优先待核实风险提示汇总（即便其他量表总分下降，始终优先呈现） */
  globalPriorityRiskAlerts: Array<{
    scaleCode: string;
    reasons: string[];
  }>;
  trajectories: ScaleTrajectory[];
  latestSnapshots: LatestScaleSnapshot[];
  defaultItemDiffs: Record<string, ItemDiffResult>;
}

/**
 * 确定性判定量表变化方向分类
 */
export function getScaleClinicalDirection(
  scaleCode: ScaleCode
): ScaleClinicalDirection {
  if (NON_CLINICAL_TRAJECTORY_SCALES.has(scaleCode)) {
    return "NON_CLINICAL";
  }
  const def = getScaleDefinition(scaleCode);
  if (def.isNonClinical) return "NON_CLINICAL";
  if (POSITIVE_TRAJECTORY_SCALES.has(scaleCode) || def.isPositiveScale) {
    return "POSITIVE";
  }
  return "SYMPTOM";
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function parseSubScores(subScoresJson: string | null): SubscaleScore[] {
  if (!subScoresJson) return [];
  try {
    const parsed = JSON.parse(subScoresJson);
    if (Array.isArray(parsed)) {
      return parsed.filter(
        (x): x is SubscaleScore =>
          x !== null &&
          typeof x === "object" &&
          typeof x.key === "string" &&
          typeof x.score === "number"
      );
    }
  } catch {
    // 忽略损坏 JSON
  }
  return [];
}

export function parseAnswersRecord(answersJson: string): Record<string, number> {
  try {
    const parsed = JSON.parse(answersJson);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      const out: Record<string, number> = {};
      for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
        if (typeof v === "number" && Number.isFinite(v)) {
          out[k] = v;
        }
      }
      return out;
    }
  } catch {
    // 忽略损坏 JSON
  }
  return {};
}

function persistedRawSumScore(input:AnalyticsAssessmentInput):number|null {
  return typeof input.rawSumScore==="number" && Number.isFinite(input.rawSumScore)
    ? round2(input.rawSumScore) : null;
}

/**
 * 计算临界参考值跨越状态（第二层测量解释）
 */
function evaluateCutoffTransition(params: {
  direction: ScaleClinicalDirection;
  firstScore: number | null;
  latestScore: number | null;
  clinicalCutoff: number | null;
  comparable: boolean;
}): { code: CutoffTransitionCode; label: string } {
  const { direction, firstScore, latestScore, clinicalCutoff, comparable } = params;
  if (
    !comparable ||
    direction === "NON_CLINICAL" ||
    clinicalCutoff === null ||
    firstScore === null ||
    latestScore === null
  ) {
    return {
      code: "NO_CUTOFF",
      label:
        direction === "NON_CLINICAL"
          ? "非临床维度（无病理临界参考线）"
          : !comparable
            ? "版本/单位不可直接跨段比较临界跨越"
            : "该指标无单一总分临界参考线",
    };
  }

  // 对症状量表：>= cutoff 为位于参考线上方（需关注）；对正向量表（如 WHO-5 <= 50, RSES < 15）：< cutoff 为偏低关注
  const firstAtRisk =
    direction === "POSITIVE"
      ? firstScore < clinicalCutoff
      : firstScore >= clinicalCutoff;
  const latestAtRisk =
    direction === "POSITIVE"
      ? latestScore < clinicalCutoff
      : latestScore >= clinicalCutoff;

  if (firstAtRisk && !latestAtRisk) {
    return {
      code: "CROSSED_BELOW_CUTOFF",
      label:
        direction === "POSITIVE"
          ? `跨过参考线（${clinicalCutoff}）升至常态区间`
          : `跨过初筛参考线（${clinicalCutoff}）回落至参考线下方`,
    };
  }
  if (!firstAtRisk && latestAtRisk) {
    return {
      code: "CROSSED_ABOVE_CUTOFF",
      label:
        direction === "POSITIVE"
          ? `跌破参考线（${clinicalCutoff}）进入资源偏低区间`
          : `跨过初筛参考线（${clinicalCutoff}）升至需关注区间`,
    };
  }
  if (firstAtRisk && latestAtRisk) {
    return {
      code: "STAYED_ABOVE_CUTOFF",
      label:
        direction === "POSITIVE"
          ? `两次均位于参考线（${clinicalCutoff}）以下（持续偏低）`
          : `两次均位于初筛参考线（${clinicalCutoff}）及以上`,
    };
  }
  return {
    code: "STAYED_BELOW_CUTOFF",
    label:
      direction === "POSITIVE"
        ? `两次均位于参考线（${clinicalCutoff}）及以上`
        : `两次均位于初筛参考线（${clinicalCutoff}）下方`,
  };
}

/**
 * 构建纯客观分数变化描述（第一层测量解释：绝不做疗效定论）
 */
function buildObservationFact(params: {
  scaleCode: ScaleCode;
  direction: ScaleClinicalDirection;
  count: number;
  comparable: boolean;
  firstScore: number | null;
  latestScore: number | null;
  firstRawSumScore: number | null;
  latestRawSumScore: number | null;
  delta: number | null;
  displayUnit: string;
}): string {
  const {
    scaleCode,
    direction,
    count,
    comparable,
    firstScore,
    latestScore,
    firstRawSumScore,
    latestRawSumScore,
    delta,
    displayUnit,
  } = params;

  if (count < 2) {
    if (latestScore !== null) {
      if (scaleCode === "WHO-5" && latestRawSumScore !== null) {
        return `单次基线测量：换算分 ${latestScore}（0–100），对应原始分 ${latestRawSumScore}（0–25）。`;
      }
      return `单次基线测量：当前分值 ${latestScore}（${displayUnit}）。`;
    }
    return "单次基线测量（多维度计分，详见各维度剖面）。";
  }

  if (!comparable) {
    return "历次记录存在不同量表版本、译本或计分单位，已按可比分段隔离展示，不可直接跨版本相减。";
  }

  if (firstScore === null || latestScore === null || delta === null) {
    return direction === "NON_CLINICAL"
      ? "多维度非临床特质/风格复测记录，请对照各维度分值变动与会谈核实。"
      : "多维度复测记录（不合算总分），请按各维度分值变化分别检视。";
  }

  const absDelta = Math.abs(delta);
  const verb =
    delta < 0 ? `较基线下降 ${absDelta} 分` : delta > 0 ? `较基线上升 ${absDelta} 分` : "与基线分值持平（差值 0）";

  if (scaleCode === "WHO-5" && firstRawSumScore !== null && latestRawSumScore !== null) {
    const rawDelta = round2(latestRawSumScore - firstRawSumScore);
    const rawSign = rawDelta > 0 ? "+" : "";
    return `换算分${verb}（${firstScore} → ${latestScore}，0–100）；同次原始分 ${firstRawSumScore} → ${latestRawSumScore}（${rawSign}${rawDelta}，0–25）。`;
  }

  return `${verb}（${firstScore} → ${latestScore}，单位：${displayUnit}）。`;
}

/**
 * 独立检测最新记录的风险优先信号（P1：即便总分下降，若新增危机信号或风险条目升高，必须置顶警示）
 */
function evaluatePriorityRiskAlert(params: {
  scaleCode: ScaleCode;
  sortedAsc: readonly AnalyticsAssessmentInput[];
  incompleteCrisisForScale: readonly AnalyticsAssessmentInput[];
}): PriorityRiskAlert {
  const { scaleCode, sortedAsc, incompleteCrisisForScale } = params;
  const def = getScaleDefinition(scaleCode);
  const reasons: string[] = [];
  const newOrElevatedRiskItems: PriorityRiskAlert["newOrElevatedRiskItems"] = [];

  const hasIncompleteCrisisSignal = incompleteCrisisForScale.length > 0;
  if (hasIncompleteCrisisSignal) {
    reasons.push(
      `存在 ${incompleteCrisisForScale.length} 条因风险中断/未完成而被排除出常规趋势的危机触发记录，须优先人工核实`
    );
  }

  const latestRaw = sortedAsc[sortedAsc.length - 1];
  const prevRaw = sortedAsc.length >= 2 ? sortedAsc[sortedAsc.length - 2] : null;
  const latestCrisisFlag = Boolean(latestRaw?.crisisFlag);

  if (latestCrisisFlag) {
    reasons.push("最近一次测评触发了确定性安全危机提示，须优先启动人工安全核实");
  }

  if (latestRaw && usesCurrentScoreProvenance(scaleCode,latestRaw)) {
    const latestAns = parseAnswersRecord(latestRaw.answersJson);
    const prevAns = prevRaw && usesCurrentScoreProvenance(scaleCode,prevRaw) ? parseAnswersRecord(prevRaw.answersJson) : null;

    // 检查该量表所有带危机阈值规则的条目（PHQ-9 第 9 题、SCL-90 第 15 题、ASQ 1-5 题等）
    const checkedIndices = new Set<number>();
    for (const rule of def.crisisRules ?? []) {
      if (typeof rule.itemIndex !== "number") continue;
      if (checkedIndices.has(rule.itemIndex)) continue;
      checkedIndices.add(rule.itemIndex);
      const itemDef = def.items.find((i) => i.index === rule.itemIndex);
      const currVal = latestAns[String(rule.itemIndex)];
      const prevVal = prevAns ? (prevAns[String(rule.itemIndex)] ?? null) : null;
      if (typeof currVal === "number" && currVal >= (rule.thresholdGte ?? 1)) {
        const elevated = prevVal === null || currVal > prevVal;
        newOrElevatedRiskItems.push({
          itemId: rule.itemIndex,
          prompt: itemDef?.prompt ?? `第 ${rule.itemIndex} 题`,
          prevScore: prevVal,
          currScore: currVal,
        });
        if (elevated) {
          reasons.push(
            `风险条目第 ${rule.itemIndex} 题当前得分 ${currVal}${prevVal !== null ? `（前次 ${prevVal}，较前次升高）` : ""}，严禁因总分下降而忽略`
          );
        }
      }
    }
  }

  return {
    hasAlert:
      hasIncompleteCrisisSignal ||
      latestCrisisFlag ||
      newOrElevatedRiskItems.length > 0,
    reasons: Array.from(new Set(reasons)),
    latestCrisisFlag,
    hasIncompleteCrisisSignal,
    newOrElevatedRiskItems,
  };
}

/**
 * 根据方向、量程跨度与风险跃升，确定性输出向后兼容的趋势分桶码
 */
function classifyScoreTrend(params: {
  direction: ScaleClinicalDirection;
  firstScore: number;
  latestScore: number;
  span: number;
  firstRiskLevel?: string;
  latestRiskLevel?: string;
  firstCrisis?: boolean;
  latestCrisis?: boolean;
  hasPriorityRiskAlert?: boolean;
}): TrendStatusCode {
  const {
    direction,
    firstScore,
    latestScore,
    span,
    firstRiskLevel,
    latestRiskLevel,
    firstCrisis,
    latestCrisis,
    hasPriorityRiskAlert,
  } = params;

  const delta = round2(latestScore - firstScore);

  if (direction === "NON_CLINICAL") {
    return delta === 0 ? "STABLE" : "DIMENSION_SHIFT";
  }

  if (hasPriorityRiskAlert && latestCrisis) {
    return "WORSENED";
  }

  // 统一换算为「朝有利方向变化量 favorableDelta」（>0 朝有利方向，<0 朝不利方向）
  const favorableDelta = direction === "POSITIVE" ? delta : -delta;

  const safeSpan = Math.max(1, span);
  const sigThreshold =
    safeSpan <= 6 ? 2 : Math.max(4, round1(safeSpan * 0.15));
  const mildThreshold =
    safeSpan <= 6 ? 1 : Math.max(2, round1(safeSpan * 0.06));
  const worseThreshold =
    safeSpan <= 6 ? 1 : Math.max(3, round1(safeSpan * 0.12));

  const prevRank = firstRiskLevel ? (RISK_RANK[firstRiskLevel] ?? 0) : 0;
  const currRank = latestRiskLevel ? (RISK_RANK[latestRiskLevel] ?? 0) : 0;
  const riskEscalated =
    (latestCrisis && !firstCrisis) || (currRank >= 3 && currRank > prevRank);

  if (riskEscalated || favorableDelta <= -worseThreshold) {
    return "WORSENED";
  }
  if (favorableDelta >= sigThreshold) {
    return "SIGNIFICANT_IMPROVEMENT";
  }
  if (favorableDelta >= mildThreshold) {
    return "MILD_IMPROVEMENT";
  }
  return "STABLE";
}

/**
 * 确定性计算单个来访者档案的完整纵向统计、四层心理测量解释、版本可比性与默认原卷对比。
 * 安全边界：
 * - 强制过滤有效授权（consentShareToTeacher === true && !consentRevokedAt && consentScope !== "TEACHER"）；
 * - 强制排除含 INCOMPLETE 标记的未完成答卷进入常规趋势与均值统计（P0-1）；
 * - 若被排除的 INCOMPLETE 答卷触发了危机信号，独立暴露在 excludedIncompleteCrisisEvents 与 priorityRiskAlert 中，确保绝不漏检（P0-03 & P1）。
 */
export function buildCaseAnalytics(
  rawAssessments: readonly AnalyticsAssessmentInput[]
): CaseAnalyticsResult {
  // 1. P0-5 / P0-04：仅纳入有效授权且未撤回的测评
  const authorized = rawAssessments.filter(hasActiveCounselorConsent);

  // 2. P0-1 & P0-03：不完整答卷绝不纳入常规趋势统计，但单独记录其中含危机信号的事件
  const validForTrend: AnalyticsAssessmentInput[] = [];
  const incompleteCrisisByScale = new Map<string, AnalyticsAssessmentInput[]>();
  const excludedIncompleteCrisisEvents: ExcludedRiskEventSummary[] = [];
  let excludedIncompleteCount = 0;

  for (const a of authorized) {
    const flags = parseValidityFlags(a.validityFlagsJson);
    if (flags.includes("INCOMPLETE")) {
      excludedIncompleteCount += 1;
      if (a.crisisFlag) {
        const list = incompleteCrisisByScale.get(a.scaleCode) ?? [];
        list.push(a);
        incompleteCrisisByScale.set(a.scaleCode, list);
        excludedIncompleteCrisisEvents.push({
          assessmentId: a.id,
          scaleCode: a.scaleCode,
          sessionTag: a.sessionTag ?? null,
          assessedAt: (a.submittedAt ?? a.createdAt).toISOString(),
          reason:
            "该答卷未完成（已排除出常规分数趋势统计），但触发了确定性安全风险信号，须按危机流程人工跟进。",
        });
      }
      continue;
    }
    validForTrend.push(a);
  }

  // 按量表分组
  const byScale = new Map<ScaleCode, AnalyticsAssessmentInput[]>();
  for (const a of validForTrend) {
    const parsed = ScaleCodeSchema.safeParse(a.scaleCode);
    if (!parsed.success) continue;
    const list = byScale.get(parsed.data) ?? [];
    list.push(a);
    byScale.set(parsed.data, list);
  }

  const trajectories: ScaleTrajectory[] = [];
  const latestSnapshots: LatestScaleSnapshot[] = [];
  const defaultItemDiffs: Record<string, ItemDiffResult> = {};
  const globalPriorityRiskAlerts: Array<{
    scaleCode: string;
    reasons: string[];
  }> = [];

  for (const [scaleCode, list] of byScale.entries()) {
    const def = getScaleDefinition(scaleCode);
    const meta = getScaleMetadata(scaleCode);
    const direction = getScaleClinicalDirection(scaleCode);
    const interpretationCategory =
      meta?.interpretationCategory ??
      (direction === "POSITIVE"
        ? "POSITIVE_RESOURCE"
        : direction === "NON_CLINICAL"
          ? "PERSONALITY"
          : "SYMPTOM");
    const totalRange = getScaleTotalRange(scaleCode);
    const metrics = TREND_METRICS_BY_SCALE[scaleCode] ?? [];
    const totalMetric = metrics.find((m) => m.key === "total");
    const clinicalCutoff = totalMetric?.reference ?? null;
    const displayUnit = meta?.displayUnit ?? "分值";
    const rawUnit = meta?.rawUnit ?? displayUnit;

    // 按时间正序排列（初测 -> 最近一次）
    const sortedAsc = [...list].sort(
      (a, b) =>
        (a.submittedAt ?? a.createdAt).getTime() -
        (b.submittedAt ?? b.createdAt).getTime()
    );

    const factorMetaMap = new Map<string, TrajectoryFactorMeta>();
    for (const m of metrics) {
      if (m.key === "total") continue;
      factorMetaMap.set(m.key, {
        key: m.key,
        name: m.label,
        min: m.min,
        max: m.max,
        clinicalCutoff: m.reference ?? null,
      });
    }

    const points: TrajectoryPoint[] = sortedAsc.map((a) => {
      const subs = parseSubScores(a.subScoresJson);
      const factorScores: Record<string, number> = {};
      for (const s of subs) {
        factorScores[s.key] = round2(s.score);
        if (!factorMetaMap.has(s.key)) {
          const r = getSubscaleRange(s.key, scaleCode);
          factorMetaMap.set(s.key, {
            key: s.key,
            name: s.name,
            min: r.min,
            max: r.max,
            clinicalCutoff: r.reference ?? null,
          });
        }
      }
      return {
        assessmentId: a.id,
        createdAt: (a.submittedAt ?? a.createdAt).toISOString(),
        sessionTag: a.sessionTag ?? null,
        scaleVersion: storedScoreProvenance(a).version,
        scoreUnit: storedScoreProvenance(a).unit,
        totalScore: def.hasTotalScore ? round2(a.totalScore) : null,
        rawSumScore: persistedRawSumScore(a),
        factorScores,
        riskLevel: a.riskLevel,
        riskBadge: mapRiskLevelToBadge(a.riskLevel),
        crisisFlag: a.crisisFlag,
        validityFlags: parseValidityFlags(a.validityFlagsJson),
      };
    });

    // 版本与单位可比性分段校验（P1：不同译本/版本或原始分 vs 换算分严禁直接相减）
    const segments: ComparableSegment[] = [];
    for (const pt of points) {
      const lastSeg = segments[segments.length - 1];
      if (
        lastSeg && pt.scaleVersion!==UNVERIFIED_VERSION && pt.scoreUnit!==UNVERIFIED_UNIT &&
        lastSeg.scaleVersion === pt.scaleVersion &&
        lastSeg.scoreUnit === pt.scoreUnit
      ) {
        lastSeg.pointCount += 1;
        lastSeg.latestAssessmentId = pt.assessmentId;
        lastSeg.latestScore = pt.totalScore;
        lastSeg.delta =
          lastSeg.firstScore !== null && lastSeg.latestScore !== null
            ? round2(lastSeg.latestScore - lastSeg.firstScore)
            : null;
      } else {
        segments.push({
          segmentIndex: segments.length + 1,
          scaleVersion: pt.scaleVersion,
          scoreUnit: pt.scoreUnit,
          pointCount: 1,
          firstAssessmentId: pt.assessmentId,
          latestAssessmentId: pt.assessmentId,
          firstScore: pt.totalScore,
          latestScore: pt.totalScore,
          delta: null,
        });
      }
    }

    const uniqueVersions = Array.from(new Set(points.map((p) => p.scaleVersion)));
    const uniqueUnits = Array.from(new Set(points.map((p) => p.scoreUnit)));
    const comparabilityWarnings: string[] = [];
    if (uniqueVersions.length > 1) {
      comparabilityWarnings.push(
        `检测到量表版本/译本不一致（${uniqueVersions.join(" vs. ")}），已分段隔离，不可直接跨版本相减。`
      );
    }
    if (uniqueUnits.length > 1) {
      comparabilityWarnings.push(
        `检测到计分单位不一致（${uniqueUnits.join(" vs. ")}），严禁原始分与换算分直接相减，请在同一单位分段内比较。`
      );
    }
    if (points.some(pt=>pt.scaleVersion===UNVERIFIED_VERSION||pt.scoreUnit===UNVERIFIED_UNIT)) {
      comparabilityWarnings.push("部分历史测量没有可核实的版本或单位，保留各次原记录，不计算跨次分差。");
    } else if (!sortedAsc.every(a=>usesCurrentScoreProvenance(scaleCode,a))) {
      comparabilityWarnings.push("历史计分口径与当前解释依据不一致；显示原记录，不套用现行阈值。");
    }
    const comparable = comparabilityWarnings.length === 0;
    const comparability: ComparabilityReport = {
      comparable,
      displayUnit,
      rawUnit,
      warnings: comparabilityWarnings,
      segments,
    };

    // 风险优先检测（P1）
    const priorityRiskAlert = evaluatePriorityRiskAlert({
      scaleCode,
      sortedAsc,
      incompleteCrisisForScale: incompleteCrisisByScale.get(scaleCode) ?? [],
    });
    if (priorityRiskAlert.hasAlert) {
      globalPriorityRiskAlerts.push({
        scaleCode,
        reasons: priorityRiskAlert.reasons,
      });
    }

    const factors = Array.from(factorMetaMap.values());
    const firstPt = points[0]!;
    const latestPt = points[points.length - 1]!;
    const firstRaw = sortedAsc[0]!;
    const latestRaw = sortedAsc[sortedAsc.length - 1]!;

    // 分维度初末变化摘要
    const factorSummaries: FactorChangeSummary[] = [];
    for (const fm of factors) {
      const fVal = firstPt.factorScores[fm.key];
      const lVal = latestPt.factorScores[fm.key];
      if (typeof fVal !== "number" || typeof lVal !== "number") continue;
      const fDelta = comparable && points.length>=2 ? round2(lVal - fVal) : null;
      const fPct =
        fDelta!==null && fVal !== 0
          ? round1((fDelta / Math.abs(fVal)) * 100)
          : null;
      const fTrend: TrendStatusCode =
        points.length < 2
          ? "SINGLE_BASELINE"
          : !comparable
            ? "INCOMPARABLE"
            : classifyScoreTrend({
                direction,
                firstScore: fVal,
                latestScore: lVal,
                span: Math.max(1, fm.max - fm.min),
              });
      const fObs =
        points.length < 2
          ? `基线 ${lVal}`
          : !comparable
            ? "版本/单位不可跨段直接相减"
            : fDelta === null || fDelta === 0
              ? `持平（${fVal} → ${lVal}）`
              : `${fDelta > 0 ? "上升" : "下降"} ${Math.abs(fDelta)}（${fVal} → ${lVal}）`;
      factorSummaries.push({
        key: fm.key,
        name: fm.name,
        firstScore: fVal,
        latestScore: lVal,
        delta: fDelta,
        changePercent: fPct,
        observationFact: fObs,
        trendStatus: fTrend,
        trendLabel: TREND_STATUS_LABELS[fTrend],
      });
    }

    // 主摘要（总分或无总分量表的综合维度判定）
    let firstScore: number | null = null;
    let latestScore: number | null = null;
    let firstRawSumScore: number | null = null;
    let latestRawSumScore: number | null = null;
    let delta: number | null = null;
    let changePercent: number | null = null;
    let trendStatus: TrendStatusCode = "SINGLE_BASELINE";

    if (
      def.hasTotalScore &&
      firstPt.totalScore !== null &&
      latestPt.totalScore !== null
    ) {
      firstScore = firstPt.totalScore;
      latestScore = latestPt.totalScore;
      firstRawSumScore = firstPt.rawSumScore;
      latestRawSumScore = latestPt.rawSumScore;
      if (comparable && points.length>=2) {
        delta = round2(latestScore - firstScore);
        changePercent =
          firstScore !== 0
            ? round1((delta / Math.abs(firstScore)) * 100)
            : null;
        if (points.length >= 2) {
          trendStatus = classifyScoreTrend({
            direction,
            firstScore,
            latestScore,
            span: totalRange ? Math.max(1, totalRange.max - totalRange.min) : 20,
            firstRiskLevel: firstPt.riskLevel,
            latestRiskLevel: latestPt.riskLevel,
            firstCrisis: firstPt.crisisFlag,
            latestCrisis: latestPt.crisisFlag,
            hasPriorityRiskAlert: priorityRiskAlert.hasAlert,
          });
        }
      } else if (points.length >= 2) {
        delta = null;
        changePercent = null;
        trendStatus = priorityRiskAlert.hasAlert ? "WORSENED" : "INCOMPARABLE";
      }
    } else if (points.length >= 2) {
      if (!comparable) {
        trendStatus = priorityRiskAlert.hasAlert ? "WORSENED" : "INCOMPARABLE";
      } else if (direction === "NON_CLINICAL") {
        const anyChanged = factorSummaries.some((fs) => fs.delta!==null && fs.delta !== 0);
        trendStatus = anyChanged ? "DIMENSION_SHIFT" : "STABLE";
      } else {
        if (
          priorityRiskAlert.hasAlert ||
          factorSummaries.some((fs) => fs.trendStatus === "WORSENED") ||
          (latestPt.crisisFlag && !firstPt.crisisFlag)
        ) {
          trendStatus = "WORSENED";
        } else if (
          factorSummaries.some(
            (fs) => fs.trendStatus === "SIGNIFICANT_IMPROVEMENT"
          )
        ) {
          trendStatus = "SIGNIFICANT_IMPROVEMENT";
        } else if (
          factorSummaries.some((fs) => fs.trendStatus === "MILD_IMPROVEMENT")
        ) {
          trendStatus = "MILD_IMPROVEMENT";
        } else {
          trendStatus = "STABLE";
        }
      }
    }

    const cutoffEval = evaluateCutoffTransition({
      direction,
      firstScore,
      latestScore,
      clinicalCutoff,
      comparable,
    });

    const observationFact = buildObservationFact({
      scaleCode,
      direction,
      count: points.length,
      comparable,
      firstScore,
      latestScore,
      firstRawSumScore,
      latestRawSumScore,
      delta,
      displayUnit,
    });

    const rciAssessment: RciAssessmentInfo = {
      status: "NOT_AVAILABLE_PENDING_NORM",
      canComputeRci: false,
      publishedMcidNote: meta?.publishedMcidNote ?? null,
      note: "当前未配置经适用人群验证的量表信度（r_xx）与标准差（SD），暂不计算可靠变化指数（RCI）；严禁仅凭分差直接判定统计学可靠变化或临床疗效。",
    };

    // 综合专业标签：风险优先 > 不可比警示 > 客观观察事实（去疗效化）
    let clinicalLabel = TREND_STATUS_LABELS[trendStatus];
    if (priorityRiskAlert.hasAlert) {
      clinicalLabel = "待核实风险信号优先（存在危机或新增风险条目）";
    } else if (!comparable) {
      clinicalLabel = "计分版本或单位未核实或不一致（保留原记录，不直接相减）";
    } else if (
      points.length >= 2 &&
      cutoffEval.code === "CROSSED_BELOW_CUTOFF"
    ) {
      clinicalLabel =
        direction === "POSITIVE"
          ? "积极资源分值上升并跨过参考线（观察事实，待会谈核实）"
          : "症状分值下降并回落至参考线下方（观察事实，待会谈核实）";
    } else if (
      points.length >= 2 &&
      cutoffEval.code === "CROSSED_ABOVE_CUTOFF"
    ) {
      clinicalLabel =
        direction === "POSITIVE"
          ? "积极资源分值跌破参考线（需结合会谈核实）"
          : "症状分值跨过参考线抬升（需结合会谈核实）";
    } else if (interpretationCategory === "ATTACHMENT") {
      clinicalLabel =
        points.length < 2
          ? "亲密依恋基线画像（非临床特质）"
          : "依恋维度位置变动（非临床关系取向，不做改善/恶化定性）";
    } else if (interpretationCategory === "REGULATION_STYLE") {
      clinicalLabel =
        points.length < 2
          ? "情绪调节策略基线（非临床风格）"
          : "情绪调节策略使用变动（非临床风格，不做改善/恶化定性）";
    } else if (interpretationCategory === "PERSONALITY") {
      clinicalLabel =
        points.length < 2
          ? "大五人格特质基线（非临床画像）"
          : "维度变动（非临床特质画像，不做改善/恶化定性）";
    }

    const summary: ScaleChangeSummary = {
      count: points.length,
      firstAssessmentId: firstPt.assessmentId,
      latestAssessmentId: latestPt.assessmentId,
      firstDate: firstPt.createdAt,
      latestDate: latestPt.createdAt,
      firstScore,
      latestScore,
      firstRawSumScore,
      latestRawSumScore,
      delta,
      changePercent,
      observationFact,
      cutoffTransition: cutoffEval.code,
      cutoffTransitionLabel: cutoffEval.label,
      rciAssessment,
      comparability,
      priorityRiskAlert,
      clinicalLabel,
      trendStatus,
      trendLabel:
        priorityRiskAlert.hasAlert
          ? clinicalLabel
          : TREND_STATUS_LABELS[trendStatus],
      trendDisclaimer: TREND_DISCLAIMER,
      factorSummaries,
    };

    trajectories.push({
      scaleCode,
      scaleName: def.name,
      scaleShortName: def.shortName,
      direction,
      interpretationCategory,
      hasTotalScore: def.hasTotalScore,
      totalRange: totalRange
        ? { min: totalRange.min, max: totalRange.max }
        : null,
      clinicalCutoff,
      displayUnit,
      rawUnit,
      factors,
      points,
      summary,
    });

    // 跨量表最新状态快照
    const latestSubs = parseSubScores(latestRaw.subScoresJson);
    let topFactorText: string | null = null;
    if (latestSubs.length > 0) {
      const sortedSubs = [...latestSubs].sort((a, b) => b.score - a.score);
      topFactorText = sortedSubs
        .slice(0, 2)
        .map((s) => `${s.name} ${round2(s.score)}`)
        .join(" / ");
    }

    latestSnapshots.push({
      scaleCode,
      scaleName: def.name,
      scaleShortName: def.shortName,
      direction,
      interpretationCategory,
      hasTotalScore: def.hasTotalScore,
      assessmentId: latestPt.assessmentId,
      sessionTag: latestPt.sessionTag,
      assessedAt: latestPt.createdAt,
      totalScore: latestPt.totalScore,
      rawSumScore: latestPt.rawSumScore,
      displayUnit,
      clinicalCutoff,
      topFactorText,
      riskLevel: latestPt.riskLevel,
      riskBadge: latestPt.riskBadge,
      crisisFlag: latestPt.crisisFlag,
      hasPriorityRiskAlert: priorityRiskAlert.hasAlert,
      validityFlags: latestPt.validityFlags,
      measurementCount: points.length,
      observationFact,
      clinicalLabel,
      trendStatus,
      trendLabel: summary.trendLabel,
    });

    // 若同量表有 >= 2 次有效测评且版本一致，默认计算「初测 vs. 最近一次」逐题原卷 Diff
    if (sortedAsc.length >= 2 && comparable) {
      defaultItemDiffs[scaleCode] = computeItemDiff({
        scaleCode,
        prev: {
          assessmentId: firstRaw.id,
          sessionTag: firstRaw.sessionTag,
          createdAt: firstPt.createdAt,
          answers: parseAnswersRecord(firstRaw.answersJson),
        },
        curr: {
          assessmentId: latestRaw.id,
          sessionTag: latestRaw.sessionTag,
          createdAt: latestPt.createdAt,
          answers: parseAnswersRecord(latestRaw.answersJson),
        },
      });
    }
  }

  // 未进入 trajectories 但存在未完成危机信号的量表，也确保进入全局优先风险提示
  for (const [scaleCode, list] of incompleteCrisisByScale.entries()) {
    if (!byScale.has(scaleCode as ScaleCode)) {
      globalPriorityRiskAlerts.push({
        scaleCode,
        reasons: [
          `${scaleCode} 存在 ${list.length} 条未完成答卷触发的安全危机信号（已独立保留处置任务，不混入常规分数趋势）。`,
        ],
      });
    }
  }

  // 轨迹排序：存在风险优先预警置顶 > 测量次数降序 > 最近测评时间倒序
  trajectories.sort((a, b) => {
    if (a.summary.priorityRiskAlert.hasAlert !== b.summary.priorityRiskAlert.hasAlert) {
      return a.summary.priorityRiskAlert.hasAlert ? -1 : 1;
    }
    if (b.points.length !== a.points.length) {
      return b.points.length - a.points.length;
    }
    return b.summary.latestDate.localeCompare(a.summary.latestDate);
  });

  // 快照按风险优先 > 高危等级 > 时间倒序排列
  latestSnapshots.sort((a, b) => {
    if (a.hasPriorityRiskAlert !== b.hasPriorityRiskAlert) {
      return a.hasPriorityRiskAlert ? -1 : 1;
    }
    const rankDiff = (RISK_RANK[b.riskLevel] ?? 0) - (RISK_RANK[a.riskLevel] ?? 0);
    if (rankDiff !== 0) return rankDiff;
    return b.assessedAt.localeCompare(a.assessedAt);
  });

  return {
    totalAuthorizedCount: authorized.length,
    includedValidCount: validForTrend.length,
    excludedIncompleteCount,
    excludedIncompleteCrisisEvents,
    globalPriorityRiskAlerts,
    trajectories,
    latestSnapshots,
    defaultItemDiffs,
  };
}

export interface ItemDiffSourceAssessment {
  assessmentId: string;
  sessionTag: string | null;
  createdAt: string;
  answers: Record<string, number>;
}

/**
 * 同量表历次原卷逐题变化对比（1..N）：
 * - 严格基于可信 SCALE_REGISTRY 还原每题原题、选项文案、反向计分换算分与危机命中状态；
 * - 症状量表：scoredScore 下降为 IMPROVED，上升为 WORSENED；
 * - 正向量表：scoredScore 上升为 IMPROVED，下降为 WORSENED；
 * - 非临床量表（IPIP-50 / ERQ / ECR-12）：changeDirection 保持 UNCHANGED，仅标注 nonClinicalChanged。
 */
export function computeItemDiff(params: {
  scaleCode: ScaleCode;
  prev: ItemDiffSourceAssessment;
  curr: ItemDiffSourceAssessment;
}): ItemDiffResult {
  const { scaleCode, prev, curr } = params;
  const def = getScaleDefinition(scaleCode);
  const direction = getScaleClinicalDirection(scaleCode);

  const emptySet = new Set<number>();
  const prevRawItems = buildRawResponseItems(def, prev.answers, emptySet);
  const currRawItems = buildRawResponseItems(def, curr.answers, emptySet);

  const items: ItemDiffRow[] = def.items.map((scaleItem, idx) => {
    const prevItem = prevRawItems[idx]!;
    const currItem = currRawItems[idx]!;

    const opts = scaleItem.options ?? def.defaultOptions;
    const optValues = opts.map((o) => o.value);
    const minVal = optValues.length > 0 ? Math.min(...optValues) : 0;
    const maxVal = optValues.length > 0 ? Math.max(...optValues) : 3;
    const span = Math.max(1, maxVal - minVal);
    const symptomHighThreshold = minVal + span * 0.6;
    const positiveLowThreshold = minVal + span * 0.4;

    const rawDelta =
      prevItem.rawScore !== null && currItem.rawScore !== null
        ? round2(currItem.rawScore - prevItem.rawScore)
        : null;
    const scoredDelta =
      prevItem.scoredScore !== null && currItem.scoredScore !== null
        ? round2(currItem.scoredScore - prevItem.scoredScore)
        : null;

    let changeDirection: ItemChangeDirection = "UNCHANGED";
    let nonClinicalChanged = false;

    if (scoredDelta !== null && scoredDelta !== 0) {
      if (direction === "NON_CLINICAL") {
        nonClinicalChanged = true;
        changeDirection = "UNCHANGED";
      } else if (direction === "POSITIVE") {
        changeDirection = scoredDelta > 0 ? "IMPROVED" : "WORSENED";
      } else {
        changeDirection = scoredDelta < 0 ? "IMPROVED" : "WORSENED";
      }
    }

    const isCrisisItem = currItem.isCrisisItem;
    const isPersistentHigh =
      direction === "SYMPTOM"
        ? prevItem.scoredScore !== null &&
          currItem.scoredScore !== null &&
          prevItem.scoredScore >= symptomHighThreshold &&
          currItem.scoredScore >= symptomHighThreshold
        : direction === "POSITIVE"
          ? prevItem.scoredScore !== null &&
            currItem.scoredScore !== null &&
            prevItem.scoredScore <= positiveLowThreshold &&
            currItem.scoredScore <= positiveLowThreshold
          : false;

    const isPersistentHighOrCrisis = isCrisisItem || isPersistentHigh;

    return {
      itemId: currItem.itemId,
      prompt: currItem.prompt,
      factorName: currItem.factorName,
      reverse: currItem.reverse,
      prevRawScore: prevItem.rawScore,
      prevOptionLabel: prevItem.optionLabel,
      prevScoredScore: prevItem.scoredScore,
      currRawScore: currItem.rawScore,
      currOptionLabel: currItem.optionLabel,
      currScoredScore: currItem.scoredScore,
      rawDelta,
      scoredDelta,
      changeDirection,
      nonClinicalChanged,
      isCrisisItem,
      isPersistentHighOrCrisis,
    };
  });

  const improvedItems = items
    .filter((i) => i.changeDirection === "IMPROVED")
    .sort(
      (a, b) =>
        Math.abs(b.scoredDelta ?? 0) - Math.abs(a.scoredDelta ?? 0) ||
        a.itemId - b.itemId
    );
  const worsenedItems = items
    .filter((i) => i.changeDirection === "WORSENED")
    .sort(
      (a, b) =>
        Math.abs(b.scoredDelta ?? 0) - Math.abs(a.scoredDelta ?? 0) ||
        a.itemId - b.itemId
    );
  const persistentHighOrCrisisItems = items.filter(
    (i) => i.isPersistentHighOrCrisis
  );

  return {
    scaleCode,
    scaleName: def.name,
    direction,
    prevAssessmentId: prev.assessmentId,
    currAssessmentId: curr.assessmentId,
    prevSessionTag: prev.sessionTag,
    currSessionTag: curr.sessionTag,
    prevDate: prev.createdAt,
    currDate: curr.createdAt,
    items,
    improvedCount: improvedItems.length,
    worsenedCount: worsenedItems.length,
    unchangedCount: items.length - improvedItems.length - worsenedItems.length,
    topImprovedItems: improvedItems.slice(0, 5),
    worsenedItems,
    persistentHighOrCrisisItems,
  };
}
