import type { ReactNode } from "react";
import { DisclaimerBanner } from "../clinical/DisclaimerBanner";
import {
  DeepEngineFactsSchema,
  type DeepEngineInput,
  type DeepPersonalFacts,
  type DeepPersonalReport,
} from "../../lib/ai/deep-report-schema";
import { verifyDeepReportNumbers } from "../../lib/ai/deep-prompts";

export type DeepPersonalReportProps = {
  engineFacts: Extract<DeepEngineInput, { kind: "PERSONAL" }>;
  report: DeepPersonalReport | null;
  name?: string;
  date?: string;
  onCatalogAction?: () => void;
  onDownloadRawCsvAction?: () => void;
  onDownloadRawJsonAction?: () => void;
};

const notes = {
  TOO_FAST: "本次作答用时较短，会谈时建议核对受测者对题干的阅读完整度。",
  STRAIGHT_LINING: "多道题选择了相同选项，建议结合临床会谈核实作答区分度。",
  INCOMPLETE: "部分题目未作答，统计分值存在信息缺失，解读时请结合原卷核验。",
};

const steps = [
  ["today10Min", "即刻稳定化建议"],
  ["twoWeekHabits", "阶段性行为与作业建议"],
  ["whenToSeekHelp", "进一步评估与协同参考"],
] as const;

const body = "whitespace-pre-line text-body leading-8 text-ink";
const section = "border-t border-line py-9 sm:py-12";
const button =
  "inline-flex min-h-11 items-center justify-center rounded-md px-5 text-meta font-medium";

function Heading({ children }: { children: ReactNode }) {
  return (
    <h2 className="mb-4 text-prompt font-semibold tracking-tight text-ink">
      {children}
    </h2>
  );
}

type Factor = DeepPersonalFacts["factors"][number];

function ProfileRow({ factor: f }: { factor: Factor }) {
  // 只换算 SVG 坐标。文字、无障碍读数和分段均使用原引擎值。
  const x = f.score === null ? null : 100 * ((f.score - f.min) / (f.max - f.min));
  return (
    <li className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 py-3.5 sm:grid-cols-[minmax(7.5rem,1fr)_minmax(0,2.1fr)_minmax(8rem,1fr)]">
      <span className="font-medium text-ink">{f.name}</span>
      <div className="col-span-2 row-start-2 sm:col-span-1 sm:col-start-2 sm:row-start-1">
        {x === null || f.score === null ? (
          <div className="border-t border-dashed border-line" aria-hidden="true" />
        ) : (
          <div
            role="meter"
            aria-label={f.name}
            aria-valuemin={f.min}
            aria-valuemax={f.max}
            aria-valuenow={f.score}
            aria-valuetext={f.score + " 分，" + f.position}
            className="relative flex h-6 items-center text-primary"
          >
            <svg
              className="h-2 w-full overflow-hidden rounded-[2px]"
              aria-hidden="true"
              viewBox="0 0 100 8"
              preserveAspectRatio="none"
              focusable="false"
            >
              <rect width="100" height="8" className="fill-line" />
              <rect width={x} height="8" fill="currentColor" />
              {[25, 50, 75].map((t) => (
                <path
                  key={t}
                  d={"M" + t + " 0v8"}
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
                cx={x + "%"}
                cy="12"
                r="4.5"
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
            <strong className="text-body text-primary">{f.score}</strong>
            <span className="ml-2 text-muted">{f.position}</span>
          </>
        )}
      </div>
    </li>
  );
}

function Profile({ facts }: { facts: DeepPersonalFacts }) {
  const { factors, scl90 } = facts;
  const first = factors[0];
  const shared =
    first && factors.every((f) => f.min === first.min && f.max === first.max);
  return (
    <>
      {scl90 && (
        <dl className="mt-6 grid grid-cols-2 gap-6 border-y border-line py-4">
          <div>
            <dt className="text-xs text-muted">阳性项目数</dt>
            <dd className="mt-1 text-prompt font-semibold text-ink">
              {scl90.positiveItemCount} 项
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted">阳性均分</dt>
            <dd className="mt-1 text-prompt font-semibold text-ink">
              {scl90.positiveMean ?? "不适用"}
            </dd>
          </div>
        </dl>
      )}
      {first && (
        <figure className="mt-8">
          <figcaption className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-meta font-semibold text-ink">各维度剖面</h2>
            <span className="text-xs text-muted">
              {shared ? `量程 ${first.min}–${first.max}` : "各维度按括号内量程绘制"}
            </span>
          </figcaption>
          <ul className="mt-2 divide-y divide-line">
            {factors.map((f) => (
              <ProfileRow
                key={f.name}
                factor={
                  shared
                    ? f
                    : { ...f, name: f.name + "（" + f.min + "–" + f.max + "）" }
                }
              />
            ))}
          </ul>
        </figure>
      )}
    </>
  );
}

function Actions({ plan }: { plan: DeepPersonalReport["actionPlan"] }) {
  return (
    <ol className="divide-y divide-line border-y border-line">
      {steps.map(([key, title]) => {
        const item = plan[key];
        const help = key === "whenToSeekHelp";
        const content = (
          <span className="block min-w-0">
            <span className="block text-meta font-semibold text-primary">
              {title}
            </span>
            <span className="mt-1.5 block whitespace-pre-line leading-7 text-ink">
              {item.action}
            </span>
            <small className="mt-2 block text-xs text-muted">
              依据 · {item.evidenceRef}
            </small>
          </span>
        );
        return (
          <li key={key}>
            {help ? (
              <div className="flex gap-3 border-l-3 border-primary bg-tint px-4 py-4 sm:px-5 sm:py-5">
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  className="mt-0.5 size-5 shrink-0 text-primary"
                >
                  <circle cx="12" cy="12" r="9" />
                  <path d="M12 11v6m0-10v2" />
                </svg>
                {content}
              </div>
            ) : (
              <label className="flex cursor-pointer gap-3 py-4 sm:py-5">
                <input
                  type="checkbox"
                  autoComplete="off"
                  className="mt-1 size-4 shrink-0 accent-primary"
                />
                {content}
              </label>
            )}
          </li>
        );
      })}
    </ol>
  );
}

function Unavailable() {
  return (
    <p role="alert" className="mx-auto max-w-2xl bg-surface p-6 text-ink">
      本次报告暂时无法展示，请稍后重试。
    </p>
  );
}

export function DeepPersonalReportView(props: DeepPersonalReportProps) {
  const source = DeepEngineFactsSchema.safeParse(props.engineFacts);
  if (!source.success || source.data.kind !== "PERSONAL") return <Unavailable />;
  const facts = source.data;
  const result = verifyDeepReportNumbers(props.report, facts);
  if (result.status === "BLOCKED" || result.data.kind !== "PERSONAL")
    return <Unavailable />;
  const r = result.data;
  const flags = facts.validityFlags;
  return (
    <>
      <DisclaimerBanner />
      <main className="min-h-dvh bg-canvas px-3 py-6 text-ink tabular-nums wrap-anywhere sm:px-6 sm:py-12">
        {/* 单层纸面文档流：去掉所有内部套框，靠宽留白与细分隔线表达章节关系 */}
        <article className="mx-auto max-w-3xl rounded-md border border-line bg-surface px-5 sm:px-11">
          <header className="py-8 sm:py-11">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h1 className="text-title font-semibold tracking-tight text-ink">
                {props.name || "量表评估报告"}
              </h1>
              <span className="text-xs text-muted">
                <span className="font-mono">{facts.scale}</span>
                {props.date ? ` · ${props.date}` : ""}
              </span>
            </div>

            {facts.totalScore !== null && (
              <div className="mt-7 flex flex-wrap items-baseline gap-x-3.5 gap-y-2 border-l-3 border-primary pl-4">
                <strong className="text-4xl font-semibold tracking-tight text-primary">
                  {facts.totalScore}
                </strong>
                <span className="text-meta text-muted">分</span>
                <span className="rounded bg-tint px-2.5 py-0.5 text-meta font-medium text-primary">
                  {facts.position}
                </span>
              </div>
            )}

            <Profile facts={facts} />

            {flags.length > 0 && (
              <aside className="mt-6 border-l-3 border-moderate bg-moderate-bg px-4 py-3 text-meta text-moderate">
                <h2 className="font-semibold">作答效度提示</h2>
                {flags.map((flag) => (
                  <p key={flag} className="mt-1">
                    {notes[flag]}
                  </p>
                ))}
              </aside>
            )}
          </header>

          <section className={section}>
            <Heading>总体评估概况</Heading>
            <p className={body}>{r.overview}</p>
          </section>

          <section className={section}>
            <Heading>核心维度剖析</Heading>
            {r.factorBreakdowns.length === 0 && (
              <p className="text-muted">
                {facts.factors.length
                  ? "本次缺少可解读的维度分数。"
                  : "这份量表按整体得分解读，不单列维度。"}
              </p>
            )}
            <div className="divide-y divide-line">
              {r.factorBreakdowns.map((f) => (
                <div key={f.factorName} className="py-5 first:pt-0 last:pb-0">
                  <h3 className="flex flex-wrap items-baseline justify-between gap-2 font-semibold text-ink">
                    {f.factorName}
                    <span className="text-meta font-medium text-primary">
                      {f.scoreLabel}
                    </span>
                  </h3>
                  <p className="mt-1 text-meta text-muted">{f.whatItMeasures}</p>
                  <p className={"mt-2.5 " + body}>{f.currentPattern}</p>
                  <p className={"mt-2.5 border-l-2 border-primary pl-4 " + body}>
                    {f.dailyImpact}
                  </p>
                </div>
              ))}
            </div>
          </section>

          <section className={section}>
            <Heading>高分条目与重点线索</Heading>
            {!r.highItemHighlights.length && (
              <p className="text-muted">本次没有需要单独列出的高分条目。</p>
            )}
            <ol className="divide-y divide-line">
              {r.highItemHighlights.map((h) => (
                <li key={h.itemId} className="py-5 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs text-muted">
                    <span className="font-semibold text-primary">
                      本次选择 {h.score} 分
                    </span>
                    {h.reverse && (
                      <span className="rounded bg-moderate-bg px-1.5 py-0.5 text-moderate">
                        反向计分
                      </span>
                    )}
                  </div>
                  <blockquote className="mt-1.5 font-semibold leading-7 text-ink">
                    “{h.itemText}”
                  </blockquote>
                  <p className={"mt-2 " + body}>{h.explanation}</p>
                </li>
              ))}
            </ol>
          </section>

          <section className={section}>
            <Heading>保护性因素与可用资源</Heading>
            <ul className="space-y-3.5">
              {r.protectiveStrengths.map((s) => (
                <li key={s} className="flex items-start gap-3">
                  <span
                    aria-hidden="true"
                    className="mt-3 size-1.5 shrink-0 rounded-xs bg-primary"
                  />
                  <p className={body}>{s}</p>
                </li>
              ))}
            </ul>
          </section>

          <section className={section}>
            <Heading>干预与会谈切入建议</Heading>
            <Actions key={JSON.stringify(r.actionPlan)} plan={r.actionPlan} />
          </section>

          <section className={section}>
            <Heading>测量边界与复测安排</Heading>
            <p className={body}>{r.limitationsAndRetest.limitations}</p>
            <p className={"mt-3 " + body}>
              {r.limitationsAndRetest.observationGuide}
            </p>
            <h3 className="mt-5 font-semibold text-ink">复测建议</h3>
            <p className={"mt-1.5 " + body}>{r.limitationsAndRetest.retest}</p>
          </section>
        </article>

        {(props.onCatalogAction ||
          props.onDownloadRawCsvAction ||
          props.onDownloadRawJsonAction) && (
          <nav
            aria-label="报告操作"
            className="mx-auto mt-6 flex max-w-3xl flex-wrap gap-3 print:hidden"
          >
            {props.onDownloadRawCsvAction && (
              <button
                type="button"
                onClick={props.onDownloadRawCsvAction}
                className={button + " flex-1 bg-primary text-surface"}
              >
                下载原始数据 (CSV)
              </button>
            )}
            {props.onDownloadRawJsonAction && (
              <button
                type="button"
                onClick={props.onDownloadRawJsonAction}
                className={button + " border border-control bg-surface"}
              >
                下载 JSON
              </button>
            )}
            {props.onCatalogAction && (
              <button
                type="button"
                onClick={props.onCatalogAction}
                className={button + " flex-1 border border-control bg-surface"}
              >
                返回量表库
              </button>
            )}
          </nav>
        )}
      </main>
    </>
  );
}

export default DeepPersonalReportView;
