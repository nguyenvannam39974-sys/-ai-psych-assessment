import {
  AlertCircle,
  AlertTriangle,
  Eye,
  Repeat,
  Timer,
} from "lucide-react";
import type { RiskLevel } from "@/engine/types";

const risks = {
  URGENT: [AlertTriangle, "高危 · 优先处理", "bg-urgent text-white"],
  WATCH: [Eye, "重点关注", "bg-severe-bg text-severe"],
  NORMAL: [null, "未触发预警", "text-muted"],
} as const;

const flags = {
  INCOMPLETE: [AlertCircle, "作答不完整"],
  TOO_FAST: [Timer, "作答过快"],
  STRAIGHT_LINING: [Repeat, "直线作答"],
} as const;

export type RiskBadgeLevel = keyof typeof risks;
export type ValidityBadgeFlag = keyof typeof flags;

/**
 * 将确定性引擎输出的 5 档风险等级映射到临床看板徽章等级
 * CRITICAL / HIGH -> URGENT
 * MEDIUM          -> WATCH
 * LOW / NONE      -> NORMAL
 */
export function mapRiskLevelToBadge(riskLevel: RiskLevel | string): RiskBadgeLevel {
  if (riskLevel === "CRITICAL" || riskLevel === "HIGH") {
    return "URGENT";
  }
  if (riskLevel === "MEDIUM") {
    return "WATCH";
  }
  return "NORMAL";
}

type Props = {
  risk: RiskBadgeLevel;
  validity?: readonly ValidityBadgeFlag[];
};

export function RiskAndValidityBadges({ risk, validity = [] }: Props) {
  const [Icon, label, tone] = risks[risk];
  const base =
    "inline-flex items-center gap-1.5 rounded px-2 py-0.5 text-xs font-medium";
  return (
    <div className="flex flex-wrap items-center gap-2">
      {/* 标签只给特别的信息：常规未触发预警以朴素文字呈现，高危与重点关注才使用色块标签 */}
      {risk === "NORMAL" ? (
        <span className="text-xs text-muted">{label}</span>
      ) : (
        <span className={`${base} ${tone}`}>
          {Icon && <Icon aria-hidden="true" size={14} />}
          {label}
        </span>
      )}
      {Array.from(new Set(validity)).map((flag) => {
        const [Mark, text] = flags[flag];
        return (
          <span
            key={flag}
            className={`${base} border border-dashed border-moderate bg-moderate-bg text-moderate`}
          >
            <Mark aria-hidden="true" size={14} />
            <span className="sr-only">作答效度待复核，</span>
            {text}
          </span>
        );
      })}
    </div>
  );
}
