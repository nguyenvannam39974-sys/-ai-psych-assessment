"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ArrowDownRight,
  ArrowUpRight,
  GitCompare,
  Minus,
} from "lucide-react";
import { ScaleCodeSchema, type ScaleCode } from "@/engine";
import {
  computeItemDiff,
  type ItemDiffResult,
  type ItemDiffRow,
} from "@/lib/counselor-analytics";

export interface ComparableAssessmentItem {
  id: string;
  scaleCode: string;
  scaleName: string;
  sessionTag: string | null;
  validityFlags: string[];
  submittedAt: string;
  answers: Record<string, number>;
}

export interface CounselorItemDiffPanelProps {
  assessments: readonly ComparableAssessmentItem[];
  defaultItemDiffs?: Readonly<Record<string, ItemDiffResult>>;
}

function formatShortDate(iso: string): string {
  return iso.replace("T", " ").slice(0, 16);
}

export function CounselorItemDiffPanel({
  assessments,
  defaultItemDiffs,
}: CounselorItemDiffPanelProps) {
  // 按量表分组且仅纳入非 INCOMPLETE 的有效测评，筛选拥有 >= 2 次记录的量表
  const comparableGroups = useMemo(() => {
    const map = new Map<
      ScaleCode,
      { scaleCode: ScaleCode; scaleName: string; records: ComparableAssessmentItem[] }
    >();

    for (const a of assessments) {
      if (a.validityFlags.includes("INCOMPLETE")) continue;
      const parsed = ScaleCodeSchema.safeParse(a.scaleCode);
      if (!parsed.success) continue;
      const existing = map.get(parsed.data);
      if (existing) {
        existing.records.push(a);
      } else {
        map.set(parsed.data, {
          scaleCode: parsed.data,
          scaleName: a.scaleName,
          records: [a],
        });
      }
    }

    const groups = Array.from(map.values())
      .filter((g) => g.records.length >= 2)
      .map((g) => ({
        ...g,
        // 时间正序（第 0 项为初测，最后一项为最近一次）
        records: [...g.records].sort((x, y) =>
          x.submittedAt.localeCompare(y.submittedAt)
        ),
      }));

    groups.sort((a, b) => b.records.length - a.records.length);
    return groups;
  }, [assessments]);

  const [selectedScale, setSelectedScale] = useState<ScaleCode | "">(
    comparableGroups[0]?.scaleCode ?? ""
  );
  const [prevId, setPrevId] = useState<string>("");
  const [currId, setCurrId] = useState<string>("");
  const [rowFilter, setRowFilter] = useState<
    "ALL" | "CHANGED" | "WORSENED_OR_HIGH"
  >("ALL");

  const activeGroup = useMemo(
    () =>
      comparableGroups.find((g) => g.scaleCode === selectedScale) ??
      comparableGroups[0] ??
      null,
    [comparableGroups, selectedScale]
  );

  // 切换量表时自动默认选「初测 vs. 最近一次」
  useEffect(() => {
    if (!activeGroup) return;
    if (selectedScale !== activeGroup.scaleCode) {
      setSelectedScale(activeGroup.scaleCode);
    }
    const first = activeGroup.records[0]!;
    const last = activeGroup.records[activeGroup.records.length - 1]!;
    setPrevId(first.id);
    setCurrId(last.id);
  }, [activeGroup, selectedScale]);

  const diffResult: ItemDiffResult | null = useMemo(() => {
    if (!activeGroup) return null;
    const prevRec =
      activeGroup.records.find((r) => r.id === prevId) ?? activeGroup.records[0]!;
    const currRec =
      activeGroup.records.find((r) => r.id === currId) ??
      activeGroup.records[activeGroup.records.length - 1]!;

    // 若刚好匹配服务端预计算的默认 Diff，直接复用；否则客户端即时计算
    const precomputed = defaultItemDiffs?.[activeGroup.scaleCode];
    if (
      precomputed &&
      precomputed.prevAssessmentId === prevRec.id &&
      precomputed.currAssessmentId === currRec.id
    ) {
      return precomputed;
    }

    return computeItemDiff({
      scaleCode: activeGroup.scaleCode,
      prev: {
        assessmentId: prevRec.id,
        sessionTag: prevRec.sessionTag,
        createdAt: prevRec.submittedAt,
        answers: prevRec.answers,
      },
      curr: {
        assessmentId: currRec.id,
        sessionTag: currRec.sessionTag,
        createdAt: currRec.submittedAt,
        answers: currRec.answers,
      },
    });
  }, [activeGroup, prevId, currId, defaultItemDiffs]);

  if (comparableGroups.length === 0 || !activeGroup || !diffResult) {
    return (
      <section className="rounded-md border border-line bg-surface p-5 sm:p-6">
        <h2 className="flex items-center gap-2 text-prompt font-semibold text-ink">
          <GitCompare aria-hidden size={20} className="text-primary" />
          同量表历次原卷逐题对比
        </h2>
        <p className="mt-2 text-meta text-muted">
          当同一量表累积 2 次及以上完整且已授权测评记录后，此处将自动开启 1..N 逐题选项对比与改善/加重项标注。
        </p>
      </section>
    );
  }

  const visibleItems: ItemDiffRow[] = diffResult.items.filter((row) => {
    if (rowFilter === "CHANGED") {
      return row.changeDirection !== "UNCHANGED" || row.nonClinicalChanged;
    }
    if (rowFilter === "WORSENED_OR_HIGH") {
      return (
        row.changeDirection === "WORSENED" || row.isPersistentHighOrCrisis
      );
    }
    return true;
  });

  const isNonClinical = diffResult.direction === "NON_CLINICAL";

  return (
    <section className="rounded-md border border-line bg-surface p-5 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-prompt font-semibold text-ink">
            <GitCompare aria-hidden size={20} className="text-primary" />
            同量表历次原卷逐题对比
          </h2>
          <p className="mt-1 text-meta text-muted">
            可自由选择任意两次有效测评进行 1..N 逐题并排核对，反向计分题已按计分方向换算变化。
          </p>
        </div>

        {/* 量表选择器 */}
        <div className="no-print flex flex-wrap gap-1.5">
          {comparableGroups.map((g) => (
            <button
              key={g.scaleCode}
              type="button"
              onClick={() => setSelectedScale(g.scaleCode)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                g.scaleCode === activeGroup.scaleCode
                  ? "border-primary bg-primary text-white"
                  : "border-line bg-canvas text-ink hover:border-primary/50"
              }`}
            >
              {g.scaleCode}（{g.records.length} 次）
            </button>
          ))}
        </div>
      </div>

      {/* 基准次 vs. 对比次选择器 */}
      <div className="no-print grid gap-3 rounded-md border border-line bg-canvas p-3.5 sm:grid-cols-2">
        <label className="block text-xs font-medium text-ink">
          基准次（前测）
          <select
            aria-label="选择基准次测评"
            value={prevId}
            onChange={(e) => setPrevId(e.target.value)}
            className="mt-1 min-h-10 w-full rounded-lg border border-control bg-surface px-3 text-meta"
          >
            {activeGroup.records.map((rec, idx) => (
              <option key={rec.id} value={rec.id}>
                第 {idx + 1} 次 · {rec.sessionTag || "未标节点"} ·{" "}
                {formatShortDate(rec.submittedAt)}
              </option>
            ))}
          </select>
        </label>

        <label className="block text-xs font-medium text-ink">
          对比次（后测 / 最近一次）
          <select
            aria-label="选择对比次测评"
            value={currId}
            onChange={(e) => setCurrId(e.target.value)}
            className="mt-1 min-h-10 w-full rounded-lg border border-control bg-surface px-3 text-meta"
          >
            {activeGroup.records.map((rec, idx) => (
              <option key={rec.id} value={rec.id}>
                第 {idx + 1} 次 · {rec.sessionTag || "未标节点"} ·{" "}
                {formatShortDate(rec.submittedAt)}
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* 自动筛选摘要卡：改善最明显 / 反弹加重 / 持续高分或危机 */}
      {!isNonClinical ? (
        <div className="grid gap-3 md:grid-cols-3">
          <div className="rounded-md border border-normal/25 bg-normal-bg/60 p-3.5 space-y-1.5">
            <p className="text-xs font-semibold text-normal">
              改善项（共 {diffResult.improvedCount} 题）
            </p>
            {diffResult.topImprovedItems.length > 0 ? (
              <ul className="space-y-1 text-xs text-ink">
                {diffResult.topImprovedItems.slice(0, 3).map((it) => (
                  <li key={it.itemId} className="truncate">
                    #{it.itemId} {it.prompt}（{it.prevRawScore}→{it.currRawScore}）
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-muted">本次对比暂无明显改善题项。</p>
            )}
          </div>

          <div className="rounded-md border border-urgent/25 bg-urgent-bg/45 p-3.5 space-y-1.5">
            <p className="text-xs font-semibold text-urgent">
              反弹 / 加重项（共 {diffResult.worsenedCount} 题）
            </p>
            {diffResult.worsenedItems.length > 0 ? (
              <ul className="space-y-1 text-xs text-ink">
                {diffResult.worsenedItems.slice(0, 3).map((it) => (
                  <li key={it.itemId} className="truncate">
                    #{it.itemId} {it.prompt}（{it.prevRawScore}→{it.currRawScore}）
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-muted">本次对比未出现反弹或加重项。</p>
            )}
          </div>

          <div className="rounded-md border border-moderate/30 bg-moderate-bg/50 p-3.5 space-y-1.5">
            <p className="text-xs font-semibold text-moderate">
              持续高分项（共 {diffResult.persistentHighOrCrisisItems.length} 题）
            </p>
            {diffResult.persistentHighOrCrisisItems.length > 0 ? (
              <ul className="space-y-1 text-xs text-ink">
                {diffResult.persistentHighOrCrisisItems.slice(0, 3).map((it) => (
                  <li key={it.itemId} className="truncate">
                    #{it.itemId} {it.prompt}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-muted">未见持续高分题项。</p>
            )}
          </div>
        </div>
      ) : (
        <p className="rounded-md border border-line bg-canvas px-4 py-2.5 text-xs text-muted">
          {diffResult.scaleCode} 为非临床人格/风格维度量表，以下对比仅客观展示逐题作答选项变动，不作“改善/恶化”临床定性。
        </p>
      )}

      {/* 快捷过滤栏 */}
      <div className="no-print flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setRowFilter("ALL")}
          className={`min-h-9 rounded-lg border px-3 text-xs font-medium ${
            rowFilter === "ALL"
              ? "border-primary bg-tint text-primary"
              : "border-line bg-canvas text-muted"
          }`}
        >
          全部题目（{diffResult.items.length}）
        </button>
        <button
          type="button"
          onClick={() => setRowFilter("CHANGED")}
          className={`min-h-9 rounded-lg border px-3 text-xs font-medium ${
            rowFilter === "CHANGED"
              ? "border-primary bg-tint text-primary"
              : "border-line bg-canvas text-muted"
          }`}
        >
          仅看有变化项（
          {
            diffResult.items.filter(
              (r) => r.changeDirection !== "UNCHANGED" || r.nonClinicalChanged
            ).length
          }
          ）
        </button>
        {!isNonClinical && (
          <button
            type="button"
            onClick={() => setRowFilter("WORSENED_OR_HIGH")}
            className={`min-h-9 rounded-lg border px-3 text-xs font-medium ${
              rowFilter === "WORSENED_OR_HIGH"
                ? "border-primary bg-tint text-primary"
                : "border-line bg-canvas text-muted"
            }`}
          >
            仅看加重 / 持续高分项
          </button>
        )}
      </div>

      {/* 1..N 逐题并排对比表 */}
      <div className="overflow-x-auto rounded-md border border-line">
        <table className="w-full min-w-[640px] border-collapse text-left text-meta">
          <thead className="bg-canvas text-xs text-muted">
            <tr className="border-b border-line">
              <th scope="col" className="px-3 py-2.5 w-14">
                题号
              </th>
              <th scope="col" className="px-3 py-2.5">
                原题干与维度
              </th>
              <th scope="col" className="px-3 py-2.5 w-40">
                基准次（{diffResult.prevSessionTag || "前测"}）
              </th>
              <th scope="col" className="px-3 py-2.5 w-40">
                对比次（{diffResult.currSessionTag || "后测"}）
              </th>
              <th scope="col" className="px-3 py-2.5 w-32">
                变化方向
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line text-xs sm:text-meta">
            {visibleItems.length === 0 ? (
              <tr>
                <td
                  colSpan={5}
                  className="px-4 py-8 text-center text-muted"
                >
                  当前筛选条件下无匹配题目。
                </td>
              </tr>
            ) : (
              visibleItems.map((row) => {
                const rowBg =
                  row.changeDirection === "WORSENED"
                    ? "bg-urgent-bg/20"
                    : row.changeDirection === "IMPROVED"
                      ? "bg-normal-bg/35"
                      : "bg-surface";
                return (
                  <tr key={row.itemId} className={rowBg}>
                    <td className="px-3 py-2.5 font-semibold text-muted">
                      #{row.itemId}
                    </td>
                    <td className="px-3 py-2.5">
                      <p className="text-ink leading-5">{row.prompt}</p>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        {row.factorName && (
                          <span className="rounded bg-canvas px-1.5 py-0.5 text-[11px] text-muted border border-line">
                            {row.factorName}
                          </span>
                        )}
                        {row.reverse && (
                          <span className="rounded bg-moderate-bg px-1.5 py-0.5 text-[11px] font-medium text-moderate">
                            反向计分
                          </span>
                        )}
                        {row.isPersistentHighOrCrisis && (
                          <span className="rounded bg-moderate-bg px-1.5 py-0.5 text-[11px] font-medium text-moderate">
                            持续高分
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-ink">
                      {row.prevRawScore !== null ? (
                        <div>
                          <span className="font-semibold">
                            {row.prevRawScore} 分
                          </span>
                          {row.prevOptionLabel && (
                            <p className="text-xs text-muted">
                              {row.prevOptionLabel}
                            </p>
                          )}
                        </div>
                      ) : (
                        <span className="text-muted">未作答</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-ink">
                      {row.currRawScore !== null ? (
                        <div>
                          <span className="font-semibold">
                            {row.currRawScore} 分
                          </span>
                          {row.currOptionLabel && (
                            <p className="text-xs text-muted">
                              {row.currOptionLabel}
                            </p>
                          )}
                        </div>
                      ) : (
                        <span className="text-muted">未作答</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5">
                      {row.changeDirection === "IMPROVED" ? (
                        <span className="inline-flex items-center gap-1 rounded-md bg-normal-bg px-2 py-0.5 text-xs font-semibold text-normal">
                          <ArrowDownRight aria-hidden size={13} />
                          改善（原始 {row.rawDelta! > 0 ? `+${row.rawDelta}` : row.rawDelta}）
                        </span>
                      ) : row.changeDirection === "WORSENED" ? (
                        <span className="inline-flex items-center gap-1 rounded-md bg-urgent-bg px-2 py-0.5 text-xs font-semibold text-urgent">
                          <ArrowUpRight aria-hidden size={13} />
                          加重（原始 {row.rawDelta! > 0 ? `+${row.rawDelta}` : row.rawDelta}）
                        </span>
                      ) : row.nonClinicalChanged ? (
                        <span className="inline-flex items-center gap-1 rounded-md bg-tint px-2 py-0.5 text-xs font-medium text-primary">
                          变动（{row.rawDelta! > 0 ? `+${row.rawDelta}` : row.rawDelta}）
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs text-muted">
                          <Minus aria-hidden size={12} />
                          无变化
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
