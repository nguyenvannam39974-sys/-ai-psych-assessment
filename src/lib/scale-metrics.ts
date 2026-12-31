import type { ScaleCode } from "@/engine";

export interface TrendMetric {
  key: string;
  label: string;
  min: number;
  max: number;
  reference?: number;
}

export interface FactorRange {
  min: number;
  max: number;
  reference?: number;
}

/**
 * 24 套量表按量表维度隔离的得分范围（解决 DASS-21 与 SCL-90 同名 depression/anxiety 区间冲突）
 */
export const SCALE_SUBSCALE_RANGES: Readonly<
  Partial<Record<ScaleCode, Readonly<Record<string, FactorRange>>>>
> = {
  "DASS-21": {
    depression: { min: 0, max: 42, reference: 14 },
    anxiety: { min: 0, max: 42, reference: 10 },
    stress: { min: 0, max: 42, reference: 19 },
  },
  "SCL-90": {
    somatization: { min: 1, max: 5, reference: 2 },
    obsessive: { min: 1, max: 5, reference: 2 },
    interpersonal: { min: 1, max: 5, reference: 2 },
    depression: { min: 1, max: 5, reference: 2 },
    anxiety: { min: 1, max: 5, reference: 2 },
    hostility: { min: 1, max: 5, reference: 2 },
    phobic: { min: 1, max: 5, reference: 2 },
    paranoid: { min: 1, max: 5, reference: 2 },
    psychoticism: { min: 1, max: 5, reference: 2 },
    other: { min: 1, max: 5, reference: 2 },
  },
  "IPIP-50": {
    openness: { min: 1, max: 5 },
    conscientiousness: { min: 1, max: 5 },
    extraversion: { min: 1, max: 5 },
    agreeableness: { min: 1, max: 5 },
    neuroticism: { min: 1, max: 5 },
  },
  CBI: {
    personalBurnout: { min: 0, max: 100, reference: 50 },
    workBurnout: { min: 0, max: 100, reference: 50 },
    interpersonalBurnout: { min: 0, max: 100, reference: 50 },
  },
  SPIN: {
    fear: { min: 0, max: 24 },
    avoidance: { min: 0, max: 28 },
    physiological: { min: 0, max: 16 },
  },
  ERQ: {
    reappraisal: { min: 1, max: 7, reference: 4.5 },
    suppression: { min: 1, max: 7, reference: 5 },
  },
  "ECR-12": {
    attachmentAnxiety: { min: 1, max: 7, reference: 4.5 },
    attachmentAvoidance: { min: 1, max: 7, reference: 4.5 },
  },
  "OCI-R": {
    washing: { min: 0, max: 12 },
    obsessing: { min: 0, max: 12 },
    hoarding: { min: 0, max: 12 },
    ordering: { min: 0, max: 12 },
    checking: { min: 0, max: 12 },
    neutralizing: { min: 0, max: 12 },
  },
  MDQ: {
    coreSymptoms: { min: 0, max: 13, reference: 7 },
    impairment: { min: 0, max: 3, reference: 2 },
  },
};

/**
 * 全局回退分量表得分范围（供不传 scaleCode 的通用调用方使用）
 */
export const SUBSCALE_RANGES: Readonly<Record<string, FactorRange>> = {
  // DASS-21（各 7 题，0-3 求和 ×2 => 0-42）
  depression: { min: 0, max: 42, reference: 14 },
  anxiety: { min: 0, max: 42, reference: 10 },
  stress: { min: 0, max: 42, reference: 19 },
  // PCL-5 四簇（0-4 分）
  clusterB: { min: 0, max: 20 },
  clusterC: { min: 0, max: 8 },
  clusterD: { min: 0, max: 28 },
  clusterE: { min: 0, max: 24 },
  // MSPSS 三维均分（1-7）
  significantOther: { min: 1, max: 7, reference: 3 },
  family: { min: 1, max: 7, reference: 3 },
  friends: { min: 1, max: 7, reference: 3 },
  // WHO-5 百分制
  who5Percentage: { min: 0, max: 100, reference: 50 },
  // AUDIT 三领域
  consumption: { min: 0, max: 12 },
  dependence: { min: 0, max: 12 },
  harm: { min: 0, max: 16 },
  // SCL-90 独有因子（1-5 均分）
  somatization: { min: 1, max: 5, reference: 2 },
  obsessive: { min: 1, max: 5, reference: 2 },
  interpersonal: { min: 1, max: 5, reference: 2 },
  hostility: { min: 1, max: 5, reference: 2 },
  phobic: { min: 1, max: 5, reference: 2 },
  paranoid: { min: 1, max: 5, reference: 2 },
  psychoticism: { min: 1, max: 5, reference: 2 },
  other: { min: 1, max: 5, reference: 2 },
  // IPIP-50 五维均分（1-5）
  openness: { min: 1, max: 5 },
  conscientiousness: { min: 1, max: 5 },
  extraversion: { min: 1, max: 5 },
  agreeableness: { min: 1, max: 5 },
  neuroticism: { min: 1, max: 5 },
  // CBI 三维均分（0-100）
  personalBurnout: { min: 0, max: 100, reference: 50 },
  workBurnout: { min: 0, max: 100, reference: 50 },
  interpersonalBurnout: { min: 0, max: 100, reference: 50 },
  // SPIN 三维
  fear: { min: 0, max: 24 },
  avoidance: { min: 0, max: 28 },
  physiological: { min: 0, max: 16 },
  // ERQ 双维均分（1-7）
  reappraisal: { min: 1, max: 7, reference: 4.5 },
  suppression: { min: 1, max: 7, reference: 5 },
  // ECR-12 双维均分（1-7）
  attachmentAnxiety: { min: 1, max: 7, reference: 4.5 },
  attachmentAvoidance: { min: 1, max: 7, reference: 4.5 },
  // OCI-R 六因子（0-12）
  washing: { min: 0, max: 12 },
  obsessing: { min: 0, max: 12 },
  hoarding: { min: 0, max: 12 },
  ordering: { min: 0, max: 12 },
  checking: { min: 0, max: 12 },
  neutralizing: { min: 0, max: 12 },
  // MDQ 摘要维度
  coreSymptoms: { min: 0, max: 13, reference: 7 },
  impairment: { min: 0, max: 3, reference: 2 },
};

/**
 * 24 套量表在历史趋势图中的标准指标配置
 * 注：DASS-21 / IPIP-50 / ERQ / ECR-12 严禁配置总分指标，仅配置独立维度
 */
export const TREND_METRICS_BY_SCALE: Readonly<
  Record<ScaleCode, readonly TrendMetric[]>
> = {
  // V1 首批 12 套
  "PHQ-9": [{ key: "total", label: "总分", min: 0, max: 27, reference: 10 }],
  "GAD-7": [{ key: "total", label: "总分", min: 0, max: 21, reference: 10 }],
  "DASS-21": [
    { key: "depression", label: "抑郁维度", min: 0, max: 42, reference: 14 },
    { key: "anxiety", label: "焦虑维度", min: 0, max: 42, reference: 10 },
    { key: "stress", label: "压力维度", min: 0, max: 42, reference: 19 },
  ],
  K10: [{ key: "total", label: "心理困扰总分", min: 10, max: 50, reference: 20 }],
  "PHQ-15": [{ key: "total", label: "躯体症状总分", min: 0, max: 30, reference: 10 }],
  AIS: [{ key: "total", label: "失眠总分", min: 0, max: 24, reference: 6 }],
  "PCL-5": [{ key: "total", label: "创伤应激总分", min: 0, max: 80, reference: 31 }],
  RSES: [{ key: "total", label: "自尊总分", min: 0, max: 30, reference: 15 }],
  MSPSS: [
    { key: "total", label: "总均分", min: 1, max: 7, reference: 3 },
    { key: "significantOther", label: "重要他人", min: 1, max: 7, reference: 3 },
    { key: "family", label: "家庭支持", min: 1, max: 7, reference: 3 },
    { key: "friends", label: "朋友支持", min: 1, max: 7, reference: 3 },
  ],
  "WHO-5": [{ key: "total", label: "身心健康指数", min: 0, max: 100, reference: 50 }],
  SWLS: [{ key: "total", label: "生活满意度总分", min: 5, max: 35, reference: 20 }],
  AUDIT: [{ key: "total", label: "饮酒风险总分", min: 0, max: 40, reference: 8 }],

  // V1.5 新增 12 套
  "SCL-90": [
    { key: "total", label: "总分", min: 90, max: 450, reference: 160 },
    { key: "somatization", label: "躯体化均分", min: 1, max: 5, reference: 2 },
    { key: "obsessive", label: "强迫症状均分", min: 1, max: 5, reference: 2 },
    { key: "interpersonal", label: "人际敏感均分", min: 1, max: 5, reference: 2 },
    { key: "depression", label: "抑郁均分", min: 1, max: 5, reference: 2 },
    { key: "anxiety", label: "焦虑均分", min: 1, max: 5, reference: 2 },
    { key: "hostility", label: "敌对均分", min: 1, max: 5, reference: 2 },
    { key: "phobic", label: "恐怖均分", min: 1, max: 5, reference: 2 },
    { key: "paranoid", label: "偏执均分", min: 1, max: 5, reference: 2 },
    { key: "psychoticism", label: "精神病性均分", min: 1, max: 5, reference: 2 },
    { key: "other", label: "其他（睡眠饮食）", min: 1, max: 5, reference: 2 },
  ],
  "IPIP-50": [
    { key: "openness", label: "开放性", min: 1, max: 5 },
    { key: "conscientiousness", label: "尽责性", min: 1, max: 5 },
    { key: "extraversion", label: "外倾性", min: 1, max: 5 },
    { key: "agreeableness", label: "宜人性", min: 1, max: 5 },
    { key: "neuroticism", label: "神经质", min: 1, max: 5 },
  ],
  CBI: [
    { key: "total", label: "综合倦怠均分", min: 0, max: 100, reference: 50 },
    { key: "personalBurnout", label: "个人倦怠", min: 0, max: 100, reference: 50 },
    { key: "workBurnout", label: "学业/工作倦怠", min: 0, max: 100, reference: 50 },
    { key: "interpersonalBurnout", label: "人际倦怠", min: 0, max: 100, reference: 50 },
  ],
  "ASRS-v1.1": [{ key: "total", label: "核心 6 题总分", min: 0, max: 24, reference: 14 }],
  "GPS-9": [{ key: "total", label: "拖延总分", min: 9, max: 45, reference: 30 }],
  SPIN: [
    { key: "total", label: "社交焦虑总分", min: 0, max: 68, reference: 19 },
    { key: "fear", label: "社交恐惧", min: 0, max: 24 },
    { key: "avoidance", label: "社交回避", min: 0, max: 28 },
    { key: "physiological", label: "生理不适", min: 0, max: 16 },
  ],
  "ULS-8": [{ key: "total", label: "孤独感总分", min: 8, max: 32, reference: 21 }],
  ERQ: [
    { key: "reappraisal", label: "认知重评均分", min: 1, max: 7, reference: 4.5 },
    { key: "suppression", label: "表达抑制均分", min: 1, max: 7, reference: 5 },
  ],
  BRS: [{ key: "total", label: "心理韧性均分", min: 1, max: 5, reference: 3 }],
  "ECR-12": [
    { key: "attachmentAnxiety", label: "依恋焦虑均分", min: 1, max: 7, reference: 4.5 },
    { key: "attachmentAvoidance", label: "依恋回避均分", min: 1, max: 7, reference: 4.5 },
  ],
  "OCI-R": [
    { key: "total", label: "强迫症状总分", min: 0, max: 72, reference: 21 },
    { key: "washing", label: "清洗", min: 0, max: 12 },
    { key: "obsessing", label: "强迫思维", min: 0, max: 12 },
    { key: "hoarding", label: "囤积", min: 0, max: 12 },
    { key: "ordering", label: "排序", min: 0, max: 12 },
    { key: "checking", label: "检查", min: 0, max: 12 },
    { key: "neutralizing", label: "抵消", min: 0, max: 12 },
  ],
  MDQ: [
    { key: "total", label: "核心高涨项数（0-13）", min: 0, max: 13, reference: 7 },
    { key: "impairment", label: "功能影响等级（0-3）", min: 0, max: 3, reference: 2 },
  ],
  // Task 5F 校园场景补盲 3 套
  ASQ: [{ key: "total", label: "安全快筛阳性项数（0-5）", min: 0, max: 5, reference: 1 }],
  "SAS-SV": [{ key: "total", label: "手机使用总分", min: 10, max: 60, reference: 31 }],
  SCOFF: [{ key: "total", label: "进食困扰快筛总分", min: 0, max: 5, reference: 2 }],
};

export function getSubscaleRange(
  key: string,
  scaleCode?: ScaleCode
): FactorRange {
  if (scaleCode) {
    const scoped = SCALE_SUBSCALE_RANGES[scaleCode]?.[key];
    if (scoped) return scoped;
  }
  return SUBSCALE_RANGES[key] ?? { min: 0, max: 100 };
}

/** 获取量表总分量程（无总分量表返回 null） */
export function getScaleTotalRange(scaleCode: ScaleCode): FactorRange | null {
  const totalMetric = TREND_METRICS_BY_SCALE[scaleCode]?.find(
    (m) => m.key === "total"
  );
  if (!totalMetric) return null;
  return {
    min: totalMetric.min,
    max: totalMetric.max,
    ...(totalMetric.reference !== undefined
      ? { reference: totalMetric.reference }
      : {}),
  };
}
