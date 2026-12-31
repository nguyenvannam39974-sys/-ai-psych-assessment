import { z } from "zod";

/**
 * 确定性心理量表引擎类型与 Zod 校验定义（V1.5：27 套量表 + 细粒度证据输出）
 * 架构红线：src/engine/ 下严禁引入或调用任何 LLM SDK/API。
 */

export const ScaleCodeSchema = z.enum([
  // V1 首批 12 套
  "PHQ-9",
  "GAD-7",
  "DASS-21",
  "K10",
  "PHQ-15",
  "AIS",
  "PCL-5",
  "RSES",
  "MSPSS",
  "WHO-5",
  "SWLS",
  "AUDIT",
  // V1.5 首批扩容 12 套
  "SCL-90",
  "IPIP-50",
  "CBI",
  "ASRS-v1.1",
  "GPS-9",
  "SPIN",
  "ULS-8",
  "ERQ",
  "BRS",
  "ECR-12",
  "OCI-R",
  "MDQ",
  // Task 5F 校园场景补盲 3 套（总计 27 套）
  "ASQ",
  "SAS-SV",
  "SCOFF",
]);

export type ScaleCode = z.infer<typeof ScaleCodeSchema>;

export const RiskLevelSchema = z.enum([
  "NONE",
  "LOW",
  "MEDIUM",
  "HIGH",
  "CRITICAL",
]);

export type RiskLevel = z.infer<typeof RiskLevelSchema>;

export const ValidityFlagSchema = z.enum([
  "INCOMPLETE",
  "TOO_FAST",
  "STRAIGHT_LINING",
]);

export type ValidityFlag = z.infer<typeof ValidityFlagSchema>;

export type ScaleCategory =
  | "DEPRESSION_ANXIETY"
  | "DISTRESS_SOMATIC"
  | "SLEEP_TRAUMA"
  | "WELLBEING_SUPPORT"
  | "SUBSTANCE"
  | "COMPREHENSIVE_CLINICAL"
  | "PERSONALITY_RESILIENCE"
  | "BURNOUT_ATTENTION"
  | "SOCIAL_ATTACHMENT";

export interface ScaleOption {
  value: number;
  label: string;
}

export interface ScaleItem {
  /** 从 1 开始的题号 */
  index: number;
  prompt: string;
  /** 若该题使用与量表默认不同的专属选项，在此覆盖 */
  options?: readonly ScaleOption[];
  /** 是否反向计分 */
  reverse?: boolean;
  /** 所属分量表键名（可选） */
  subscaleKey?: string;
  /** 是否为危机关键题项 */
  isCrisisItem?: boolean;
}

export interface ScoreBand {
  min: number;
  max: number;
  label: string;
  riskLevel: RiskLevel;
  summary: string;
}

export interface SubscaleDefinition {
  key: string;
  name: string;
  itemIndices: readonly number[];
  /** 聚合方式：sum 求和、mean 均分 */
  aggregation: "sum" | "mean";
  /** 换算乘数（如 DASS-21 各分量表为 2，其余默认 1） */
  multiplier?: number;
  /** 独立分级区间（可选） */
  bands?: readonly ScoreBand[];
}

export interface CrisisRuleDefinition {
  code: string;
  description: string;
  itemIndex?: number;
  thresholdGte?: number;
}

export interface ScaleDefinition {
  code: ScaleCode;
  name: string;
  shortName: string;
  category: ScaleCategory;
  description: string;
  timeframePrompt: string;
  itemCount: number;
  /** 是否计算总分（如 DASS-21 / IPIP-50 / ERQ / ECR-12 不合算临床总分） */
  hasTotalScore: boolean;
  /** 总分聚合方式 */
  totalAggregation: "sum" | "mean" | "none";
  /** 总分乘数（WHO-5 为 4，其余默认 1） */
  totalMultiplier?: number;
  /** 反向计分极值基准（公式 reverseBase - raw，如 0-3 为 3，1-5 为 6，1-7 为 8，0-100 为 100） */
  reverseBase?: number;
  /** 是否为正向保护型量表（分数越高越健康，如 WHO-5 / SWLS / RSES / MSPSS / BRS） */
  isPositiveScale?: boolean;
  /** 是否为非临床人格/特质评估（如 IPIP-50，不输出临床风险标签） */
  isNonClinical?: boolean;
  /** 筛查临界提示说明 */
  cutoffNote: string;
  /** 版权与使用范围说明 */
  licenseNotice?: string;
  /** 默认选项列表 */
  defaultOptions: readonly ScaleOption[];
  /** 题目定义清单（按题号 1..N 排序） */
  items: readonly ScaleItem[];
  /** 分量表配置 */
  subscales?: readonly SubscaleDefinition[];
  /** 总分区间分级（hasTotalScore 为 true 时使用） */
  bands?: readonly ScoreBand[];
  /** 确定性危机拦截规则 */
  crisisRules?: readonly CrisisRuleDefinition[];
}

export const SubscaleScoreSchema = z.object({
  key: z.string(),
  name: z.string(),
  score: z.number(),
  rawScore: z.number().optional(),
  label: z.string(),
  riskLevel: RiskLevelSchema,
  positive: z.boolean().optional(),
  positiveItemCount: z.number().int().nonnegative().optional(),
});

export type SubscaleScore = z.infer<typeof SubscaleScoreSchema>;

/**
 * V1.5 细粒度证据：得分最高的具体原题项
 */
export const TopHighItemSchema = z.object({
  itemId: z.number().int().positive(),
  prompt: z.string().min(1),
  rawScore: z.number(),
  maxOption: z.number(),
  /** 反向计分换算后的计分方向分值（用于困扰/特质强度排序） */
  scoredScore: z.number().optional(),
  /** 是否为反向计分题 */
  reverse: z.boolean().optional(),
});

export type TopHighItem = z.infer<typeof TopHighItemSchema>;

export const ExtraMetricsSchema = z.record(
  z.string(),
  z.union([z.number(), z.boolean(), z.string()])
);

export type ExtraMetrics = z.infer<typeof ExtraMetricsSchema>;

export const AssessmentInputSchema = z.object({
  scaleCode: ScaleCodeSchema,
  /** 键为题号字符串 "1".."N"，值为所选选项分值 */
  answers: z.record(z.string(), z.number().finite()),
  /** 作答总耗时（秒），必须为非负数 */
  durationSec: z.number().min(0),
});

export type AssessmentInput = z.infer<typeof AssessmentInputSchema>;

export const EngineEvaluationSchema = z.object({
  scaleCode: ScaleCodeSchema,
  /** DASS-21 / IPIP-50 / ERQ / ECR-12 等不合算总分量表返回 null */
  totalScore: z.number().nullable(),
  /** 供持久化表 Assessment.totalScore (Float) 使用的数值 */
  persistedTotalScore: z.number(),
  /** 总分原始未换算值 */
  rawTotalScore: z.number().nullable(),
  severityLabel: z.string(),
  riskLevel: RiskLevelSchema,
  crisisFlag: z.boolean(),
  triggeredRules: z.array(z.string()),
  validityFlags: z.array(ValidityFlagSchema),
  answeredCount: z.number().int().nonnegative(),
  itemCount: z.number().int().positive(),
  subScores: z.array(SubscaleScoreSchema),
  /** V1.5 确定性细粒度证据：得分/负荷最高的 2-4 道具体原题 */
  topHighItems: z.array(TopHighItemSchema).max(4),
  /** V1.5 确定性保护因素：得分处于良好/正向区间的维度名称（最多 4 项） */
  protectiveFactors: z.array(z.string()).max(4),
  /** V1.5 特殊筛查附加指标（如 SCL-90 阳性数/均分、ASRS 达标数、MDQ 三条件） */
  extraMetrics: ExtraMetricsSchema,
  engineVersion: z.string(),
});

export type EngineEvaluation = z.infer<typeof EngineEvaluationSchema>;
