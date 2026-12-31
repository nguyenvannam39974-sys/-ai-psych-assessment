import { usesCurrentScoreProvenance } from "@/lib/score-provenance";
import {
  ScaleCodeSchema,
  getScaleDefinition,
  type ScaleCode,
  type SubscaleScore,
} from "@/engine";
import { prisma } from "@/lib/db";
import { getScaleTotalRange } from "@/lib/scale-metrics";

export const CLIENT_CASE_STATUSES = [
  "INTAKE",
  "ACTIVE",
  "FOLLOW_UP",
  "ARCHIVED",
] as const;

export type ClientCaseStatus = (typeof CLIENT_CASE_STATUSES)[number];

export const CLIENT_CASE_STATUS_LABELS: Readonly<
  Record<ClientCaseStatus, string>
> = {
  INTAKE: "初诊中",
  ACTIVE: "咨询中",
  FOLLOW_UP: "随访期",
  ARCHIVED: "已结案归档",
};

export const ACTIVE_CASE_STATUSES: readonly ClientCaseStatus[] = [
  "INTAKE",
  "ACTIVE",
  "FOLLOW_UP",
];

/**
 * 咨询师预设施测包（Task 6A 固定 4 套专业一键组合）
 */
export interface CounselorPacketPreset {
  id: string;
  label: string;
  description: string;
  defaultSessionTag: string;
  scales: readonly ScaleCode[];
}

export const COUNSELOR_PACKET_PRESETS: readonly CounselorPacketPreset[] = [
  {
    id: "intake-comprehensive",
    label: "初诊综合包",
    description: "PHQ-9 + GAD-7 + AIS + ASQ（情绪、焦虑、睡眠与安全快筛）",
    defaultSessionTag: "T0 初诊前测",
    scales: ["PHQ-9", "GAD-7", "AIS", "ASQ"],
  },
  {
    id: "mood-tracking",
    label: "情绪追踪包",
    description: "PHQ-9 + GAD-7 + WHO-5（抑郁、焦虑与主观幸福感复测）",
    defaultSessionTag: "T1 阶段复测",
    scales: ["PHQ-9", "GAD-7", "WHO-5"],
  },
  {
    id: "symptom-panorama",
    label: "综合症状全景",
    description: "SCL-90（十维度临床症状全景评估）",
    defaultSessionTag: "T0 症状全景评估",
    scales: ["SCL-90"],
  },
  {
    id: "personality-interpersonal",
    label: "人格与人际探索",
    description: "IPIP-50 + ECR-12 + ULS-8（大五特质、亲密依恋与孤独体验）",
    defaultSessionTag: "人格与人际专题",
    scales: ["IPIP-50", "ECR-12", "ULS-8"],
  },
];

export const SESSION_TAG_SUGGESTIONS: readonly string[] = [
  "T0 初诊前测",
  "T1 第3次会谈复测",
  "T2 第6次会谈复测",
  "阶段性随访",
  "结案评估",
];

/**
 * 严格拦截身份证号（18 位与 15 位）与中国大陆 11 位手机号（含空格/短横线分隔变体）
 */
const ID_CARD_18_REGEX = /(?<!\d)\d{17}[\dXx](?!\d)/;
const ID_CARD_15_REGEX = /(?<!\d)\d{15}(?!\d)/;
const CN_MOBILE_REGEX = /(?<!\d)1[3-9]\d{9}(?!\d)/;
const CN_MOBILE_SEPARATED_REGEX = /(?<!\d)1[3-9]\d[\s-]\d{4}[\s-]\d{4}(?!\d)/;

export type PiiViolationType = "ID_CARD" | "PHONE" | null;

export function detectSensitivePii(value: string): PiiViolationType {
  const raw = value.trim();
  if (!raw) return null;

  // 先检查带分隔符的手机号与连续证件号
  if (ID_CARD_18_REGEX.test(raw) || ID_CARD_15_REGEX.test(raw)) {
    return "ID_CARD";
  }
  if (CN_MOBILE_REGEX.test(raw) || CN_MOBILE_SEPARATED_REGEX.test(raw)) {
    return "PHONE";
  }

  // 去除空格与短横线后再次检查，防止如 "110101-19950101-123X" 或 "138-0013-8000" 绕过
  const compact = raw.replace(/[\s-]+/g, "");
  if (ID_CARD_18_REGEX.test(compact) || ID_CARD_15_REGEX.test(compact)) {
    return "ID_CARD";
  }
  if (CN_MOBILE_REGEX.test(compact)) {
    return "PHONE";
  }

  return null;
}

export function getPiiViolationMessage(
  fieldLabel: string,
  violation: PiiViolationType
): string {
  if (violation === "ID_CARD") {
    return `${fieldLabel}严禁包含身份证号，请改用脱敏编号或非实名议题描述。`;
  }
  if (violation === "PHONE") {
    return `${fieldLabel}严禁包含手机号，请改用脱敏编号或非实名议题描述。`;
  }
  return "";
}

/**
 * 自动生成递增脱敏编号：C-YYYY-NNN（如 C-2026-001）
 */
export async function generateNextCaseCode(
  year: number = new Date().getFullYear()
): Promise<string> {
  const prefix = `C-${year}-`;
  const existing = await prisma.clientCase.findMany({
    where: { caseCode: { startsWith: prefix } },
    select: { caseCode: true },
  });

  let maxNum = 0;
  for (const row of existing) {
    const suffix = row.caseCode.slice(prefix.length);
    if (/^\d+$/.test(suffix)) {
      const parsed = Number.parseInt(suffix, 10);
      if (Number.isFinite(parsed) && parsed > maxNum) {
        maxNum = parsed;
      }
    }
  }

  for (let attempt = 1; attempt <= 20; attempt++) {
    const candidate = `${prefix}${String(maxNum + attempt).padStart(3, "0")}`;
    const clash = await prisma.clientCase.findUnique({
      where: { caseCode: candidate },
      select: { id: true },
    });
    if (!clash) return candidate;
  }

  return `${prefix}${Date.now().toString().slice(-5)}`;
}

export function parseCaseTags(tagsJson: string | null | undefined): string[] {
  if (!tagsJson) return [];
  try {
    const parsed = JSON.parse(tagsJson);
    if (Array.isArray(parsed)) {
      return parsed
        .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
        .map((x) => x.trim());
    }
  } catch {
    // 忽略损坏 JSON
  }
  return [];
}

export function parseBatchScaleCodes(batch: {
  scaleCodes?: string | null;
  scaleCodesJson?: string | null;
  scaleCode?: string | null;
}): string[] {
  const raw = batch.scaleCodes ?? batch.scaleCodesJson;
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.filter(
          (x): x is string => typeof x === "string" && x.length > 0
        );
      }
    } catch {
      // 忽略损坏 JSON
    }
  }
  if (batch.scaleCode) return [batch.scaleCode];
  return [];
}

export function maskParticipantName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return "匿名受测者";
  if (trimmed.length <= 1) return `${trimmed}*`;
  if (trimmed.length === 2) return `${trimmed[0]}*`;
  return `${trimmed[0]}${"*".repeat(trimmed.length - 2)}${trimmed[trimmed.length - 1]}`;
}

export function maskParticipantCode(code: string | null | undefined): string {
  if (!code) return "未登记";
  const s = code.trim();
  if (s.length <= 4) return `${s.slice(0, 1)}***`;
  return `${s.slice(0, 3)}***${s.slice(-2)}`;
}

export function parseValidityFlags(
  validityFlagsJson: string | null | undefined
): string[] {
  if (!validityFlagsJson) return [];
  try {
    const parsed = JSON.parse(validityFlagsJson);
    if (Array.isArray(parsed)) {
      return parsed.filter((x): x is string => typeof x === "string");
    }
  } catch {
    // 忽略损坏 JSON
  }
  return [];
}

export const RISK_RANK: Readonly<Record<string, number>> = {
  CRITICAL: 5,
  HIGH: 4,
  MEDIUM: 3,
  LOW: 2,
  NONE: 1,
};

export interface DeteriorationAlert {
  scaleCode: string;
  scaleName: string;
  previousScore: number | null;
  latestScore: number | null;
  delta: number | null;
  previousDate: string;
  latestDate: string;
  summary: string;
}

export interface MinimalAuthorizedAssessmentForTrend {
  scaleCode: string;
  scaleVersion?:string|null;
  scoreUnit?:string|null;
  totalScore: number;
  subScoresJson: string | null;
  riskLevel: string;
  crisisFlag: boolean;
  validityFlagsJson: string;
  submittedAt: Date | null;
  createdAt: Date;
}

/**
 * 计算单个来访者档案的「同量表复测显著恶化」预警列表：
 * - 仅接收已授权共享（consentShareToTeacher === true）的测评；
 * - 跳过不完整答卷（INCOMPLETE）与非临床人格画像（isNonClinical，如 IPIP-50）；
 * - 对正向/保护性量表（如 WHO-5 / RSES / SWLS / MSPSS / BRS），显著下降视为状态恶化；
 * - 对症状/困扰量表，显著上升或风险档实质跃升视为状态恶化。
 */
export function detectCaseDeterioration(
  authorizedAssessments: readonly MinimalAuthorizedAssessmentForTrend[]
): DeteriorationAlert[] {
  const byScale = new Map<string, MinimalAuthorizedAssessmentForTrend[]>();

  for (const item of authorizedAssessments) {
    const flags = parseValidityFlags(item.validityFlagsJson);
    if (flags.includes("INCOMPLETE")) continue;
    const list = byScale.get(item.scaleCode) ?? [];
    list.push(item);
    byScale.set(item.scaleCode, list);
  }

  const alerts: DeteriorationAlert[] = [];

  for (const [scaleCode, list] of byScale.entries()) {
    if (list.length < 2) continue;
    const parsedScale = ScaleCodeSchema.safeParse(scaleCode);
    if (!parsedScale.success) continue;
    const scaleDef = getScaleDefinition(parsedScale.data);
    if (scaleDef.isNonClinical) continue;

    // 按时间升序排列，比较最近两次有效测评
    const sorted = [...list].sort(
      (a, b) =>
        (a.submittedAt ?? a.createdAt).getTime() -
        (b.submittedAt ?? b.createdAt).getTime()
    );
    const prev = sorted[sorted.length - 2]!;
    const curr = sorted[sorted.length - 1]!;

    const prevRank = RISK_RANK[prev.riskLevel] ?? 0;
    const currRank = RISK_RANK[curr.riskLevel] ?? 0;
    const riskEscalated =
      (curr.crisisFlag && !prev.crisisFlag) ||
      (currRank >= 3 && currRank > prevRank);

    const prevDate = (prev.submittedAt ?? prev.createdAt).toISOString();
    const currDate = (curr.submittedAt ?? curr.createdAt).toISOString();

    if (!usesCurrentScoreProvenance(scaleCode,prev) || !usesCurrentScoreProvenance(scaleCode,curr)) {
      // Preserve a current recorded crisis signal, without asserting change in
      // scores or comparing risk grades produced under two unknown conventions.
      if (curr.crisisFlag) alerts.push({scaleCode,scaleName:scaleDef.shortName,
        previousScore:null,latestScore:null,delta:null,previousDate:prevDate,latestDate:currDate,
        summary:"最近记录含已保存的安全提示；版本或单位未核实，未比较分值。"});
      continue;
    }

    if (scaleDef.hasTotalScore) {
      const range = getScaleTotalRange(scaleDef.code);
      const span = range ? Math.max(1, range.max - range.min) : 20;
      const threshold =
        span <= 6 ? 1 : Math.max(3, Math.round(span * 0.15 * 10) / 10);
      const delta = Number((curr.totalScore - prev.totalScore).toFixed(2));
      const isPositive = scaleDef.isPositiveScale === true;

      const scoreWorsened = isPositive
        ? delta <= -threshold
        : delta >= threshold;

      if (scoreWorsened || riskEscalated) {
        const directionText = isPositive
          ? `由 ${prev.totalScore} 降至 ${curr.totalScore}（下降 ${Math.abs(delta)}）`
          : `由 ${prev.totalScore} 升至 ${curr.totalScore}（上升 +${Math.abs(delta)}）`;
        alerts.push({
          scaleCode: scaleDef.code,
          scaleName: scaleDef.shortName,
          previousScore: prev.totalScore,
          latestScore: curr.totalScore,
          delta,
          previousDate: prevDate,
          latestDate: currDate,
          summary: scoreWorsened ? `${scaleDef.code} 复测分值较上次出现较大幅度波动（观察事实，需会谈核实）：${directionText}` : "最新记录的风险标签有变动，需核实；不等同于分数恶化。",
        });
      }
    } else {
      // 无总分多维量表（如 DASS-21 / ERQ / ECR-12）：检查风险跃升或任一临床维度显著上升
      let subWorsenedText: string | null = null;
      try {
        const prevSubs = prev.subScoresJson
          ? (JSON.parse(prev.subScoresJson) as SubscaleScore[])
          : [];
        const currSubs = curr.subScoresJson
          ? (JSON.parse(curr.subScoresJson) as SubscaleScore[])
          : [];
        for (const cSub of currSubs) {
          const pSub = prevSubs.find((x) => x.key === cSub.key);
          if (!pSub) continue;
          const diff = Number((cSub.score - pSub.score).toFixed(2));
          if (scaleDef.code === "DASS-21" && diff >= 6) {
            subWorsenedText = `${cSub.name}由 ${pSub.score} 升至 ${cSub.score}（+${diff}）`;
            break;
          }
          if (scaleDef.code === "ECR-12" && diff >= 1.0) {
            subWorsenedText = `${cSub.name}由 ${pSub.score} 升至 ${cSub.score}（+${diff}）`;
            break;
          }
        }
      } catch {
        subWorsenedText = null;
      }

      if (subWorsenedText || riskEscalated) {
        alerts.push({
          scaleCode: scaleDef.code,
          scaleName: scaleDef.shortName,
          previousScore: null,
          latestScore: null,
          delta: null,
          previousDate: prevDate,
          latestDate: currDate,
          summary: subWorsenedText
            ? `${scaleDef.code} 复测维度分值上升（观察事实，需会谈核实）：${subWorsenedText}`
            : `${scaleDef.code} 复测风险等级较前次抬升（需会谈核实）`,
        });
      }
    }
  }

  return alerts;
}
