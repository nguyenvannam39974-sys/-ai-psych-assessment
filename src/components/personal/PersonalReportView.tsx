"use client";

import { ArrowLeft, Download, Info } from "lucide-react";
import { DisclaimerBanner } from "../clinical/DisclaimerBanner";
import type { ScaleId } from "./ScaleCatalogView";

export type ValidityFlag = "TOO_FAST" | "STRAIGHT_LINING" | "INCOMPLETE";
export type Factor = {
  name: string;
  score: number | null;
  min?: number;
  max: number;
  position: string;
};
export type PersonalResult = {
  scale: ScaleId;
  name: string;
  date: string;
  validityFlags: readonly ValidityFlag[];
  state: string;
  advice: readonly { action: string; evidenceRef: string }[];
  limitations: string;
  helpSeeking: string;
} & (
  | { totalScore: number; position: string; factors?: readonly Factor[] }
  | { totalScore: null; factors: readonly Factor[] }
);
export type PersonalReportProps = {
  report: PersonalResult;
  onCatalogAction: () => void;
  onDownloadRawCsvAction?: () => void;
  onDownloadRawJsonAction?: () => void;
};

const notes = {
  TOO_FAST: "本次作答用时较短，会谈时建议核对受测者对题干的阅读完整度。",
  STRAIGHT_LINING: "多道题选择了相同选项，建议结合临床会谈核实作答区分度。",
  INCOMPLETE: "部分题目未作答，本次记录不完整，解读时请结合原卷核验缺失信息。",
};

export function PersonalReportView(props: PersonalReportProps) {
  const {
    report: r,
    onCatalogAction,
    onDownloadRawCsvAction,
    onDownloadRawJsonAction,
  } = props;
  const flags = Array.from(new Set(r.validityFlags));
  const factors = r.factors ?? [];
  return (
    <>
      <DisclaimerBanner />
      <main className="mx-auto max-w-3xl bg-canvas px-4 py-8 sm:py-12 text-ink tabular-nums wrap-anywhere">
        {/* 单一纸面文档流，去掉多层嵌套边框卡片 */}
        <article className="rounded-md border border-line bg-surface px-5 sm:px-10">
          <header className="py-8">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h1 className="text-title font-semibold tracking-tight">
                {r.name}
              </h1>
              <span className="text-xs text-muted">
                <span className="font-mono">{r.scale}</span> · <time>{r.date}</time>
              </span>
            </div>

            {r.totalScore !== null && (
              <div className="mt-6 flex flex-wrap items-baseline gap-3 border-l-3 border-primary pl-4">
                <strong className="text-4xl font-semibold text-primary">
                  {r.totalScore}
                </strong>
                <span className="text-meta text-muted">分</span>
                <span className="rounded bg-tint px-2.5 py-0.5 text-meta font-medium text-primary">
                  {r.position}
                </span>
              </div>
            )}

            {factors.length > 0 ? (
              <div className="mt-8 space-y-5">
                <h2 className="text-meta font-semibold text-ink">各维度得分</h2>
                {factors.map(({ name, score, min = 0, max, position }) => {
                  const valid =
                    score !== null &&
                    [score, min, max].every(Number.isFinite) &&
                    max > min &&
                    score >= min &&
                    score <= max;
                  return (
                    <div key={name}>
                      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                        <span className="font-medium">{name}</span>
                        <span className="text-meta text-muted">
                          {valid
                            ? `${score} / ${max} 分 · ${position}`
                            : "暂无有效分数"}
                        </span>
                      </div>
                      {valid && (
                        <div
                          role="meter"
                          aria-label={name}
                          aria-valuemin={min}
                          aria-valuemax={max}
                          aria-valuenow={score}
                          className="h-2 overflow-hidden rounded-[2px] bg-line"
                        >
                          <div
                            className="h-full bg-primary"
                            style={{
                              width: `${(100 * (score - min)) / (max - min)}%`,
                            }}
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              r.totalScore === null && (
                <p className="mt-6 text-muted">暂无可展示的分量表得分。</p>
              )
            )}

            {flags.length > 0 && (
              <aside className="mt-6 border-l-3 border-moderate bg-moderate-bg px-4 py-3 text-meta text-moderate">
                <h2 className="mb-1 flex items-center gap-2 font-semibold">
                  <Info aria-hidden size={16} />
                  作答效度提示
                </h2>
                {flags.map((f) => (
                  <p key={f}>{notes[f]}</p>
                ))}
              </aside>
            )}
          </header>

          <section className="border-t border-line py-8">
            <h2 className="text-prompt font-semibold">评估概况</h2>
            <p className="mt-3 leading-8">{r.state}</p>
            {r.advice.length > 0 && (
              <div className="mt-8 border-t border-line pt-7">
                <h2 className="text-prompt font-semibold">干预与调节参考</h2>
                <ol className="mt-4 divide-y divide-line">
                  {r.advice.slice(0, 3).map(({ action, evidenceRef }, i) => (
                    <li className="py-3.5 first:pt-0 last:pb-0" key={i}>
                      <p className="leading-7 text-ink">{action}</p>
                      <small className="mt-1 block text-xs text-muted">
                        依据 · {evidenceRef}
                      </small>
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </section>

          <section className="border-t border-line py-8">
            <h2 className="font-semibold text-ink">测量边界</h2>
            <p className="mt-1.5 text-muted leading-7">{r.limitations}</p>
            <h2 className="mt-6 font-semibold text-ink">临床跟进参考</h2>
            <p className="mt-1.5 leading-7">{r.helpSeeking}</p>
          </section>
        </article>

        <nav className="mt-6 flex flex-wrap gap-3 print:hidden">
          {onDownloadRawCsvAction && (
            <button
              type="button"
              onClick={onDownloadRawCsvAction}
              className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-md bg-primary px-4 text-meta font-medium text-white"
            >
              <Download aria-hidden size={16} />
              下载原始数据 (CSV)
            </button>
          )}
          {onDownloadRawJsonAction && (
            <button
              type="button"
              onClick={onDownloadRawJsonAction}
              className="flex min-h-11 items-center justify-center gap-2 rounded-md border border-control bg-surface px-4 text-meta font-medium"
            >
              下载 JSON
            </button>
          )}
          <button
            type="button"
            onClick={onCatalogAction}
            className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-md border border-control bg-surface px-4 text-meta font-medium"
          >
            <ArrowLeft aria-hidden size={17} />
            返回量表库
          </button>
        </nav>
      </main>
    </>
  );
}
