"use client";

import { useState } from "react";
import {
  CheckCircle2,
  ClipboardList,
  Clock3,
  Compass,
  Download,
  FileWarning,
  HeartHandshake,
  LockKeyhole,
  MessageSquareText,
  Sparkles,
} from "lucide-react";
import type { ScaleCode } from "@/engine";
import type { RawResponseItem } from "@/lib/raw-responses";
import {
  downloadScaleRawCsv,
  downloadScaleRawJson,
  type ScaleRawDataExportInput,
} from "@/lib/raw-data-export";
import { adaptTeacherReportForCounselor } from "@/lib/counselor-report-adapter";
import { DisclaimerBanner } from "@/components/clinical/DisclaimerBanner";
import { RiskAndValidityBadges } from "@/components/clinical/RiskAndValidityBadges";

export interface CounselorFactorScoreItem {
  key?: string;
  name: string;
  score: number | null;
  min?: number;
  max?: number;
  position?: string;
  focus?: boolean;
  whatItMeasures?: string;
}

export interface CounselorScl90Summary {
  positiveItemCount: number;
  positiveMean: number | null;
}

export interface ClinicalProfessionalReport {
  kind: "TEACHER";
  riskFocus: readonly string[];
  questions: readonly {
    focus: string;
    question: string;
    purpose?: string;
    watchFor?: string;
  }[];
  referralCriteria: readonly string[];
  caseOverview?: string;
  factorInterpretations?: readonly {
    factorKey: string;
    factorName: string;
    whatItMeasures: string;
    campusObservation: string;
    hypothesisToVerify: string;
  }[];
  factorPatterns?: readonly {
    factorNames: readonly string[];
    prompt: string;
  }[];
  highItemOriginals?: readonly {
    itemId: string;
    itemText: string;
    score: number;
    scoredScore?: number;
    reverse?: boolean;
    interviewFocus?: string;
  }[];
  protectiveResources?: readonly {
    sourceType: "OBSERVED" | "CONDITIONAL_CUE";
    text: string;
  }[];
  followUpPlan?: {
    immediateActions: readonly string[];
    campusSupport: readonly string[];
    referralTriggers: readonly string[];
  };
  limitationsAndRetest?: {
    retestWindow: string;
    validityNote: string;
    nonDiagnosticNote: string;
  };
}

export type CounselorAssessmentDetailProps =
  | { authorized: false }
  | {
      authorized: true;
      maskedId: string;
      sessionLabel: string;
      scale: ScaleCode;
      scaleName?: string;
      isNonClinical?: boolean;
      assessedAt: string;
      durationSeconds: number | null;
      totalScore: number | null;
      position: string;
      totalRange?: { min: number; max: number; reference?: number } | null;
      scl90?: CounselorScl90Summary | null;
      factorScores: readonly CounselorFactorScoreItem[];
      rawResponseItems?: readonly RawResponseItem[];
      caseRef?: string | null;
      validity: readonly ("INCOMPLETE" | "TOO_FAST" | "STRAIGHT_LINING")[];
      validityInterpretation: string;
      fallbackNotice?: string | null;
      report: ClinicalProfessionalReport | null;
    };

const NO_TOTAL_SCALES = new Set<string>([
  "DASS-21",
  "IPIP-50",
  "ERQ",
  "ECR-12",
]);

const panel = "rounded-md border border-line bg-surface p-5 sm:p-6";
const heading = "mb-4 flex items-center gap-2 text-prompt font-semibold";

function clampPercent(val: number, min: number, max: number): number {
  if (!Number.isFinite(val) || !Number.isFinite(min) || !Number.isFinite(max) || max <= min) {
    return 0;
  }
  const pct = ((val - min) / (max - min)) * 100;
  return Math.max(0, Math.min(100, pct));
}

function FactorMeterRow({
  factor: f,
  showRangeInLabel,
}: {
  factor: CounselorFactorScoreItem;
  showRangeInLabel: boolean;
}) {
  const hasRange =
    typeof f.min === "number" &&
    typeof f.max === "number" &&
    f.max > f.min &&
    f.score !== null;
  const pct = hasRange ? clampPercent(f.score!, f.min!, f.max!) : null;
  const label =
    showRangeInLabel && typeof f.min === "number" && typeof f.max === "number"
      ? `${f.name}（${f.min}–${f.max}）`
      : f.name;

  return (
    <li className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 py-3 sm:grid-cols-[minmax(8.5rem,1.1fr)_minmax(0,2fr)_minmax(8.5rem,1fr)]">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="font-medium text-ink">{label}</span>
        {f.focus && (
          <span className="rounded bg-tint px-1.5 py-0.5 text-xs font-medium text-primary">
            重点关注
          </span>
        )}
      </div>

      <div className="col-span-2 row-start-2 sm:col-span-1 sm:col-start-2 sm:row-start-1">
        {pct === null || f.score === null ? (
          <div className="border-t border-dashed border-line" aria-hidden="true" />
        ) : (
          <div
            role="meter"
            aria-label={f.name}
            aria-valuemin={f.min}
            aria-valuemax={f.max}
            aria-valuenow={f.score}
            aria-valuetext={`${f.score} 分，${f.position ?? ""}`}
            className={`relative flex h-6 items-center ${f.focus ? "text-primary" : "text-muted"}`}
          >
            <svg
              className="h-2 w-full overflow-hidden rounded-[2px]"
              aria-hidden="true"
              viewBox="0 0 100 10"
              preserveAspectRatio="none"
              focusable="false"
            >
              <rect width="100" height="10" className="fill-line" />
              <rect width={pct} height="10" fill="currentColor" />
              {[25, 50, 75].map((t) => (
                <path
                  key={t}
                  d={`M${t} 0v10`}
                  strokeWidth="1.5"
                  vectorEffect="non-scaling-stroke"
                  className="stroke-surface"
                />
              ))}
            </svg>
            <svg
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 h-6 w-full overflow-visible"
              focusable="false"
            >
              <circle
                cx={`${pct}%`}
                cy="12"
                r="5.5"
                fill="currentColor"
                className="stroke-surface"
                strokeWidth="2"
              />
            </svg>
          </div>
        )}
      </div>

      <div className="max-w-44 text-right text-meta sm:max-w-none">
        {f.score === null ? (
          <span className="text-muted">暂无有效分数</span>
        ) : (
          <>
            <strong className={f.focus ? "text-body text-primary" : "text-body text-ink"}>
              {f.score}
            </strong>
            {f.position && <span className="ml-2 text-muted">{f.position}</span>}
          </>
        )}
      </div>
    </li>
  );
}

function RawResponseDetailPanel({
  items,
  scaleCode,
  exportInput,
}: {
  items: readonly RawResponseItem[];
  scaleCode: string;
  exportInput?: ScaleRawDataExportInput;
}) {
  const [filter, setFilter] = useState<"ALL" | "HIGH" | "REVERSE">("ALL");

  const highCount = items.filter((it) => it.isHighItem).length;
  const reverseCount = items.filter((it) => it.reverse).length;
  const hasFactors = items.some((it) => Boolean(it.factorName));

  const visibleItems = items.filter((it) => {
    if (filter === "HIGH") return it.isHighItem;
    if (filter === "REVERSE") return it.reverse;
    return true;
  });

  return (
    <section className={panel} aria-label="原始答卷逐题明细">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-prompt font-semibold">
            <ClipboardList aria-hidden size={20} className="text-primary" />
            原始答卷逐题明细（{scaleCode} · 共 {items.length} 题）
          </h2>
          <p className="mt-1 text-meta text-muted">
            完整还原来访者 1–{items.length} 题的原始选择与计分方向，辅助会谈前快速核实关键原题作答。
          </p>
        </div>

        <div
          role="group"
          aria-label="原始答卷题目筛选"
          className="flex flex-wrap items-center gap-2"
        >
          <button
            type="button"
            onClick={() => setFilter("ALL")}
            aria-pressed={filter === "ALL"}
            className={`min-h-10 rounded-lg px-3 text-xs font-medium transition ${
              filter === "ALL"
                ? "bg-primary text-white"
                : "border border-control bg-surface text-ink hover:border-primary"
            }`}
          >
            全部题目（{items.length}）
          </button>
          <button
            type="button"
            onClick={() => setFilter("HIGH")}
            aria-pressed={filter === "HIGH"}
            className={`min-h-10 rounded-md px-3 text-xs font-medium transition ${
              filter === "HIGH"
                ? "bg-primary text-white"
                : "border border-control bg-surface text-ink hover:border-primary"
            }`}
          >
            仅看高分项（{highCount}）
          </button>
          <button
            type="button"
            onClick={() => setFilter("REVERSE")}
            aria-pressed={filter === "REVERSE"}
            className={`min-h-10 rounded-md px-3 text-xs font-medium transition ${
              filter === "REVERSE"
                ? "bg-primary text-white"
                : "border border-control bg-surface text-ink hover:border-primary"
            }`}
          >
            仅看反向计分项（{reverseCount}）
          </button>
          {exportInput && (
            <>
              <button
                type="button"
                onClick={() => downloadScaleRawCsv(exportInput)}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-md border border-primary bg-tint px-3 text-xs font-medium text-primary hover:bg-primary hover:text-white transition"
              >
                <Download aria-hidden size={14} />
                下载原始 CSV
              </button>
              <button
                type="button"
                onClick={() => downloadScaleRawJson(exportInput)}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-md border border-control bg-surface px-3 text-xs font-medium text-ink hover:border-primary hover:text-primary transition"
              >
                JSON
              </button>
            </>
          )}
        </div>
      </div>

      {visibleItems.length === 0 ? (
        <p className="mt-5 rounded-md bg-canvas py-8 text-center text-meta text-muted">
          当前筛选条件下暂无对应题目。
        </p>
      ) : (
        <div className="mt-5 overflow-x-auto rounded-md border border-line">
          <table className="w-full min-w-[680px] border-collapse text-left text-meta">
            <thead className="bg-canvas text-xs text-muted">
              <tr>
                <th scope="col" className="w-16 px-3 py-3 font-semibold">
                  题号
                </th>
                <th scope="col" className="px-3 py-3 font-semibold">
                  量表原题
                </th>
                <th scope="col" className="w-44 px-3 py-3 font-semibold">
                  所选选项与原始分
                </th>
                <th scope="col" className="w-36 px-3 py-3 font-semibold">
                  计分方向
                </th>
                {hasFactors && (
                  <th scope="col" className="w-32 px-3 py-3 font-semibold">
                    所属维度
                  </th>
                )}
                <th scope="col" className="w-32 px-3 py-3 font-semibold">
                  证据标记
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {visibleItems.map((item) => (
                <tr
                  key={item.itemId}
                  className={item.isHighItem ? "bg-tint/45" : "bg-surface"}
                >
                  <td className="px-3 py-3 font-semibold text-muted">
                    #{item.itemId}
                  </td>
                  <td className="px-3 py-3 leading-6 text-ink">
                    {item.prompt}
                  </td>
                  <td className="px-3 py-3">
                    {item.rawScore === null ? (
                      <span className="rounded bg-moderate-bg px-2 py-0.5 text-xs font-medium text-moderate">
                        未作答
                      </span>
                    ) : (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <strong className="rounded bg-canvas px-1.5 py-0.5 text-ink">
                          {item.rawScore} 分
                        </strong>
                        {item.optionLabel && (
                          <span className="text-xs text-muted">
                            {item.optionLabel}
                          </span>
                        )}
                      </div>
                    )}
                  </td>
                  <td className="px-3 py-3">
                    {item.reverse ? (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded bg-moderate-bg px-2 py-0.5 text-xs font-medium text-moderate">
                          反向计分
                        </span>
                        {item.scoredScore !== null && (
                          <span className="text-xs text-muted">
                            计 {item.scoredScore} 分
                          </span>
                        )}
                      </div>
                    ) : (
                      <span className="text-xs text-muted">正向计分</span>
                    )}
                  </td>
                  {hasFactors && (
                    <td className="px-3 py-3 text-xs text-muted">
                      {item.factorName ?? "—"}
                    </td>
                  )}
                  <td className="px-3 py-3">
                    {item.isHighItem ? (
                      <span className="rounded bg-tint px-2 py-0.5 text-xs font-semibold text-primary">
                        高分证据
                      </span>
                    ) : (
                      <span className="text-xs text-muted">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export function CounselorAssessmentDetailView(p: CounselorAssessmentDetailProps) {
  const [activeTab, setActiveTab] = useState<"REPORT" | "RAW">("REPORT");

  if (!p.authorized) {
    return (
      <main className="mx-auto max-w-xl px-4 py-16">
        <section role="alert" className={panel}>
          <LockKeyhole aria-hidden className="mb-4 text-primary" />
          <h1 className={heading}>暂无法查看该测评记录</h1>
          <p className="text-muted">
            尚未获得来访者的报告共享授权，或来访者已撤回授权。
          </p>
        </section>
      </main>
    );
  }

  const ai = p.report ? adaptTeacherReportForCounselor(p.report) : null;
  const seconds = p.durationSeconds;
  const hasTotal =
    !NO_TOTAL_SCALES.has(p.scale) &&
    p.totalScore !== null &&
    Number.isFinite(p.totalScore);
  const totalPct =
    hasTotal && p.totalRange
      ? clampPercent(p.totalScore!, p.totalRange.min, p.totalRange.max)
      : null;

  const firstFactor = p.factorScores[0];
  const sharedFactorRange =
    Boolean(
      firstFactor &&
        typeof firstFactor.min === "number" &&
        typeof firstFactor.max === "number"
    ) &&
    p.factorScores.every(
      (f) => f.min === firstFactor!.min && f.max === firstFactor!.max
    );
  const hasAnyFactorRange = p.factorScores.some(
    (f) => typeof f.min === "number" && typeof f.max === "number"
  );

  const exportInput: ScaleRawDataExportInput | undefined =
    p.rawResponseItems && p.rawResponseItems.length > 0
      ? {
          caseCode: p.caseRef ?? p.maskedId,
          sessionTag: p.sessionLabel,
          assessedAt: p.assessedAt,
          scaleCode: p.scale,
          scaleName: p.scaleName ?? p.scale,
          totalScore: hasTotal ? p.totalScore : null,
          position: p.position,
          durationSec: p.durationSeconds,
          validityFlags: p.validity,
          subScores: p.factorScores.map((f) => ({
            ...(f.key ? { key: f.key } : {}),
            name: f.name,
            score: f.score,
            ...(f.position ? { label: f.position } : {}),
          })),
          rawItems: p.rawResponseItems,
        }
      : undefined;

  return (
    <main className="mx-auto max-w-6xl space-y-5 bg-canvas px-4 py-7 text-ink tabular-nums wrap-anywhere sm:px-6">
      {/* 1. 顶部检查结果总览卡 */}
      <header className={panel}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <p className="text-meta text-muted">
              {p.sessionLabel} · {p.scale}
              {p.scaleName && p.scaleName !== p.scale ? `（${p.scaleName}）` : ""} ·{" "}
              {p.assessedAt}
            </p>
            <h1 className="my-2 text-title font-semibold">
              来访者专业评估报告 · {p.maskedId}
            </h1>
            <div className="flex flex-wrap items-center gap-2">
              <RiskAndValidityBadges
                risk="NORMAL"
                validity={p.validity.filter((f) => f !== "INCOMPLETE")}
              />
              {p.validity.includes("INCOMPLETE") && (
                <span className="rounded bg-moderate-bg px-2 py-0.5 text-meta text-moderate">
                  未完成
                </span>
              )}
              {p.isNonClinical && (
                <span className="rounded bg-tint px-2 py-0.5 text-meta text-primary">
                  非临床风格评估
                </span>
              )}
              <span className="inline-flex items-center gap-1.5 text-meta text-muted">
                <Clock3 size={15} aria-hidden />
                作答耗时：
                {seconds !== null &&
                Number.isSafeInteger(seconds) &&
                seconds >= 0
                  ? `${Math.floor(seconds / 60)} 分 ${seconds % 60} 秒`
                  : "未记录"}
              </span>
            </div>
          </div>
          {exportInput && (
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => downloadScaleRawCsv(exportInput)}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-md border border-primary bg-tint px-3.5 text-xs font-semibold text-primary hover:bg-primary hover:text-white transition"
              >
                <Download aria-hidden size={14} />
                下载原始数据 (CSV)
              </button>
              <button
                type="button"
                onClick={() => downloadScaleRawJson(exportInput)}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-md border border-control bg-surface px-3 text-xs font-medium text-ink hover:border-primary hover:text-primary transition"
              >
                JSON
              </button>
            </div>
          )}
        </div>

        <div className="mt-5 grid gap-4 md:grid-cols-2">
          <div className="rounded-md border border-line bg-canvas p-4">
            {hasTotal ? (
              <>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="text-meta text-muted">本次总分</span>
                  {p.totalRange && (
                    <span className="text-meta text-muted">
                      量程 {p.totalRange.min}–{p.totalRange.max}
                    </span>
                  )}
                </div>
                <div className="mt-1 flex flex-wrap items-baseline gap-3">
                  <strong className="text-3xl font-semibold text-primary">
                    {p.totalScore}
                  </strong>
                  <span className="rounded-lg bg-tint px-2.5 py-0.5 text-meta font-medium text-primary">
                    {p.position}
                  </span>
                </div>
                {totalPct !== null && p.totalRange && (
                  <div
                    role="meter"
                    aria-label={`${p.scale} 总分`}
                    aria-valuemin={p.totalRange.min}
                    aria-valuemax={p.totalRange.max}
                    aria-valuenow={p.totalScore!}
                    aria-valuetext={`${p.totalScore} 分，${p.position}`}
                    className="relative mt-3 flex h-5 items-center text-primary"
                  >
                    <svg
                      className="h-2 w-full overflow-hidden rounded-[2px]"
                      aria-hidden="true"
                      viewBox="0 0 100 10"
                      preserveAspectRatio="none"
                      focusable="false"
                    >
                      <rect width="100" height="10" className="fill-line" />
                      <rect width={totalPct} height="10" fill="currentColor" />
                    </svg>
                    <svg
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 h-5 w-full overflow-visible"
                      focusable="false"
                    >
                      <circle
                        cx={`${totalPct}%`}
                        cy="10"
                        r="5"
                        fill="currentColor"
                        className="stroke-surface"
                        strokeWidth="2"
                      />
                    </svg>
                  </div>
                )}
              </>
            ) : (
              <div>
                <p className="text-meta text-muted">计分方式</p>
                <p className="mt-1 font-semibold text-ink">
                  无总分 · 多维度独立解读
                </p>
                <p className="mt-1 text-meta text-muted">
                  该量表按各独立维度分别计分，不合并计算总分，请直接查看下方多维剖面。
                </p>
              </div>
            )}
          </div>

          <div className="rounded-md border border-line bg-canvas p-4">
            <p className="text-meta font-semibold text-ink">作答过程效度核查</p>
            <p className="mt-1.5 text-meta leading-6 text-muted">
              {p.validityInterpretation}
            </p>
          </div>
        </div>

        {p.scl90 && (
          <dl className="mt-4 grid grid-cols-2 divide-x divide-line rounded-md border border-line bg-canvas py-3.5 text-center">
            <div>
              <dt className="text-meta text-muted">SCL-90 阳性项目数（单项 ≥ 2）</dt>
              <dd className="mt-1 text-prompt font-semibold text-primary">
                {p.scl90.positiveItemCount} / 90 项
              </dd>
            </div>
            <div>
              <dt className="text-meta text-muted">阳性症状均分</dt>
              <dd className="mt-1 text-prompt font-semibold text-primary">
                {p.scl90.positiveMean !== null ? p.scl90.positiveMean : "不适用"}
              </dd>
            </div>
          </dl>
        )}
      </header>

      {/* 标签页切换 */}
      {p.rawResponseItems && p.rawResponseItems.length > 0 && (
        <div
          role="tablist"
          aria-label="个案检查视图切换"
          className="inline-flex flex-wrap gap-1 rounded-md border border-line bg-surface p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "REPORT"}
            onClick={() => setActiveTab("REPORT")}
            className={`inline-flex min-h-10 items-center gap-2 rounded-lg px-4 text-meta font-medium transition ${
              activeTab === "REPORT"
                ? "bg-primary text-white"
                : "text-ink hover:bg-canvas"
            }`}
          >
            <Sparkles aria-hidden size={16} />
            深度检查与临床会谈参考
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "RAW"}
            onClick={() => setActiveTab("RAW")}
            className={`inline-flex min-h-10 items-center gap-2 rounded-lg px-4 text-meta font-medium transition ${
              activeTab === "RAW"
                ? "bg-primary text-white"
                : "text-ink hover:bg-canvas"
            }`}
          >
            <ClipboardList aria-hidden size={16} />
            原始答卷逐题明细
            <span
              className={`rounded px-2 py-0.5 text-xs ${
                activeTab === "RAW"
                  ? "bg-white/20 text-white"
                  : "bg-canvas text-muted"
              }`}
            >
              {p.rawResponseItems.length} 题
            </span>
          </button>
        </div>
      )}

      {activeTab === "RAW" && p.rawResponseItems && p.rawResponseItems.length > 0 ? (
        <RawResponseDetailPanel
          items={p.rawResponseItems}
          scaleCode={p.scale}
          exportInput={exportInput}
        />
      ) : (
        <>
          {/* 2. 多维因子可视化剖面与个案概念化假设 */}
          {p.factorScores.length > 0 && (
            <section className={panel}>
              <h2 className={heading}>
                <Compass aria-hidden size={20} className="text-primary" />
                多维因子可视化剖面
              </h2>
              {hasAnyFactorRange ? (
                <>
                  <p className="text-meta text-muted">
                    {sharedFactorRange
                      ? `各维度量程均为 ${firstFactor!.min}–${firstFactor!.max} 分。`
                      : "各维度按名称旁所示量程独立绘制。"}
                    条长表示来访者得分在量程中的位置，不代表常模排名或临床诊断结论。
                  </p>
                  <ul className="mt-3 divide-y divide-line">
                    {p.factorScores.map((f) => (
                      <FactorMeterRow
                        key={f.key ?? f.name}
                        factor={f}
                        showRangeInLabel={!sharedFactorRange}
                      />
                    ))}
                  </ul>
                </>
              ) : (
                <table className="w-full text-left text-meta">
                  <thead className="bg-canvas text-muted">
                    <tr>
                      <th scope="col" className="p-2">因子</th>
                      <th scope="col" className="p-2">得分</th>
                      <th scope="col" className="p-2">分段</th>
                    </tr>
                  </thead>
                  <tbody>
                    {p.factorScores.map((f) => (
                      <tr key={f.key ?? f.name} className="border-b border-line">
                        <th scope="row" className="p-2 font-medium">{f.name}</th>
                        <td className="p-2">{f.score ?? "—"}</td>
                        <td className="p-2">{f.position ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {ai?.factorInterpretations && ai.factorInterpretations.length > 0 && (
                <div className="mt-6 border-t border-line pt-5">
                  <h3 className="mb-3 font-semibold text-ink">
                    个案概念化假设（待会谈核实）
                  </h3>
                  <div className="grid gap-4 md:grid-cols-2">
                    {ai.factorInterpretations.map((fi) => (
                      <article
                        key={fi.factorKey}
                        className="rounded-md border border-line bg-canvas p-4 space-y-2.5"
                      >
                        <h4 className="font-semibold text-primary">{fi.factorName}</h4>
                        <p className="text-meta text-muted">
                          <span className="font-medium text-ink">测量内涵：</span>
                          {fi.whatItMeasures}
                        </p>
                        <p className="text-meta leading-6 text-ink">
                          <span className="font-medium text-primary">
                            临床观察与行为线索：
                          </span>
                          {fi.campusObservation}
                        </p>
                        <p className="border-l-2 border-primary pl-3 text-meta leading-6 text-ink">
                          <span className="font-medium text-ink">
                            个案概念化假设（待会谈核实）：
                          </span>
                          {fi.hypothesisToVerify}
                        </p>
                      </article>
                    ))}
                  </div>
                </div>
              )}

              {ai?.factorPatterns && ai.factorPatterns.length > 0 && (
                <div className="mt-6 border-t border-line pt-5">
                  <h3 className="mb-3 font-semibold text-ink">跨因子组合观察假设</h3>
                  <ul className="space-y-2.5">
                    {ai.factorPatterns.map((pat, idx) => (
                      <li
                        key={idx}
                        className="rounded-md border border-line bg-canvas p-3.5 text-meta"
                      >
                        <div className="mb-1.5 flex flex-wrap gap-1.5">
                          {pat.factorNames.map((fn) => (
                            <span
                              key={fn}
                              className="rounded bg-tint px-2 py-0.5 font-medium text-primary"
                            >
                              {fn}
                            </span>
                          ))}
                        </div>
                        <p className="leading-6 text-ink">{pat.prompt}</p>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          )}

          {/* 3–7. 专业同僚视角深度研判 */}
          <div className="space-y-5">
            {ai && ai.questions.length >= 3 && ai.questions.length <= 5 ? (
              <>
                <section className={panel}>
                  <h2 className={heading}>
                    <Sparkles aria-hidden size={20} className="text-primary" />
                    综合状态研判摘要
                  </h2>
                  <p className="mb-4 rounded-lg bg-tint px-3.5 py-2 text-meta font-semibold text-primary">
                    以下结论基于本次标准化计分生成，仅供临床评估参考，不构成医疗诊断结论
                  </p>
                  {ai.caseOverview && (
                    <p className="whitespace-pre-line text-body leading-7 text-ink">
                      {ai.caseOverview}
                    </p>
                  )}
                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    <span className="text-meta font-semibold text-muted">关注维度：</span>
                    {ai.riskFocus.length > 0 ? (
                      ai.riskFocus.map((tag) => (
                        <span
                          key={tag}
                          className="rounded-lg border border-line bg-canvas px-2.5 py-1 text-meta text-ink"
                        >
                          {tag}
                        </span>
                      ))
                    ) : (
                      <span className="text-meta text-muted">未提供专项关注维度</span>
                    )}
                  </div>
                </section>

                <section className={panel}>
                  <h2 className={heading}>
                    <FileWarning aria-hidden size={20} className="text-primary" />
                    高分与关键条目原题回溯
                  </h2>
                  {ai.highItemOriginals && ai.highItemOriginals.length > 0 ? (
                    <ol className="space-y-3">
                      {ai.highItemOriginals.map((orig) => (
                        <li
                          key={orig.itemId}
                          className="rounded-md border border-line bg-canvas p-4"
                        >
                          <div className="flex flex-wrap items-baseline justify-between gap-2">
                            <span className="min-w-0 flex-1 font-semibold leading-6 text-ink">
                              <span className="mr-1.5 font-medium text-muted">
                                #{orig.itemId}
                              </span>
                              {orig.itemText}
                            </span>
                            <div className="flex shrink-0 items-center gap-1.5">
                              <strong className="rounded bg-tint px-2 py-0.5 text-meta text-primary">
                                原始选分 · {orig.score} 分
                              </strong>
                              {orig.reverse && (
                                <span className="rounded bg-moderate-bg px-2 py-0.5 text-xs font-medium text-moderate">
                                  反向计分
                                </span>
                              )}
                            </div>
                          </div>
                          {orig.interviewFocus && (
                            <p className="mt-2.5 border-l-2 border-primary pl-3 text-meta leading-6 text-muted">
                              <span className="font-semibold text-ink">
                                会谈切入参考：
                              </span>
                              {orig.interviewFocus}
                            </p>
                          )}
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <p className="rounded-md bg-canvas p-4 text-meta leading-6 text-muted">
                      本次作答未出现单题负担突出的项目，会谈请以中性、开放的方式了解来访者近期整体情绪与生活节奏，避免预设隐性困扰。
                    </p>
                  )}
                </section>

                {ai.protectiveResources && ai.protectiveResources.length > 0 && (
                  <section className={panel}>
                    <h2 className={heading}>
                      <HeartHandshake aria-hidden size={20} className="text-primary" />
                      保护性资源与支持线索
                    </h2>
                    <ul className="space-y-3">
                      {ai.protectiveResources.map((res, idx) => (
                        <li
                          key={idx}
                          className="rounded-md border border-line bg-canvas p-4"
                        >
                          <div className="mb-1.5 flex items-center gap-2">
                            {res.sourceType === "OBSERVED" ? (
                              <span className="inline-flex items-center gap-1 rounded bg-tint px-2.5 py-0.5 text-xs font-semibold text-primary">
                                <CheckCircle2 aria-hidden size={13} />
                                本次量表实测显现
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded border border-line bg-surface px-2.5 py-0.5 text-xs font-medium text-muted">
                                待会谈核实线索
                              </span>
                            )}
                          </div>
                          <p className="text-meta leading-6 text-ink">{res.text}</p>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}

                <section className={panel}>
                  <h2 className={heading}>
                    <MessageSquareText aria-hidden size={20} className="text-primary" />
                    四阶段结构化会谈提纲
                  </h2>
                  <ol className="grid gap-3.5 md:grid-cols-2">
                    {ai.questions.map((q, i) => (
                      <li
                        key={i}
                        className="flex flex-col rounded-md border border-line bg-canvas p-4"
                      >
                        <p className="text-meta font-semibold text-primary">
                          0{i + 1} · {q.focus}
                        </p>
                        <p className="mt-2 font-medium leading-6 text-ink">
                          “{q.question}”
                        </p>
                        {q.purpose && (
                          <p className="mt-3 text-meta leading-5 text-muted">
                            <span className="font-semibold text-ink">访谈目标：</span>
                            {q.purpose}
                          </p>
                        )}
                        {q.watchFor && (
                          <p className="mt-1.5 text-meta leading-5 text-muted">
                            <span className="font-semibold text-ink">留意信号：</span>
                            {q.watchFor}
                          </p>
                        )}
                      </li>
                    ))}
                  </ol>
                </section>

                <section className={panel}>
                  <h2 className={heading}>临床跟进与干预方向参考</h2>
                  {ai.followUpPlan ? (
                    <div className="space-y-4">
                      <div className="rounded-md border border-line bg-canvas p-4">
                        <h3 className="font-semibold text-ink">优先会谈关注</h3>
                        <ul className="mt-2 list-disc space-y-1.5 pl-5 text-meta leading-6 text-ink">
                          {ai.followUpPlan.immediateActions.map((act, i) => (
                            <li key={i}>{act}</li>
                          ))}
                        </ul>
                      </div>
                      <div className="rounded-md border border-line bg-canvas p-4">
                        <h3 className="font-semibold text-ink">
                          循证干预方向与会谈切入参考
                        </h3>
                        <ul className="mt-2 list-disc space-y-1.5 pl-5 text-meta leading-6 text-ink">
                          {ai.followUpPlan.campusSupport.map((sup, i) => (
                            <li key={i}>{sup}</li>
                          ))}
                        </ul>
                      </div>
                      <div className="rounded-md border border-primary/20 bg-tint p-4">
                        <h3 className="font-semibold text-primary">
                          跨专业协同评估参考
                        </h3>
                        <ul className="mt-2 list-disc space-y-1.5 pl-5 text-meta leading-6 text-ink">
                          {ai.followUpPlan.referralTriggers.map((trg, i) => (
                            <li key={i}>{trg}</li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  ) : (
                    <div>
                      <h3 className="font-semibold text-ink">建议转介指征</h3>
                      <ul className="mt-2 list-disc space-y-1 pl-5 text-meta leading-6">
                        {ai.referralCriteria.map((item, i) => (
                          <li key={i}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {ai.limitationsAndRetest && (
                    <div className="mt-5 space-y-2 border-t border-line pt-4 text-meta leading-6 text-muted">
                      <p>
                        <strong className="text-ink">复测安排：</strong>
                        {ai.limitationsAndRetest.retestWindow}
                      </p>
                      <p>
                        <strong className="text-ink">效度提示：</strong>
                        {ai.limitationsAndRetest.validityNote}
                      </p>
                      <p>
                        <strong className="text-ink">非诊断边界：</strong>
                        {ai.limitationsAndRetest.nonDiagnosticNote}
                      </p>
                    </div>
                  )}
                </section>
              </>
            ) : (
              <section role="alert" className={panel}>
                <h2 className={heading}>专业辅助报告暂不可用</h2>
                <p className="text-meta leading-6 text-muted">
                  {p.fallbackNotice ||
                    "暂无通过安全复核的专业辅助报告，请直接依据上方确定性测量数据开展会谈。"}
                </p>
              </section>
            )}
          </div>
        </>
      )}
      <DisclaimerBanner />
    </main>
  );
}
