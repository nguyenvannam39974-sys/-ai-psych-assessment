"use client";

import { useMemo, useState } from "react";
import type { ScaleTrajectory } from "@/lib/counselor-analytics";

export interface CounselorTrendChartProps {
  trajectory: ScaleTrajectory;
}

function shortDate(iso: string): string {
  return iso.slice(5, 10);
}

/**
 * 纯前端轻量 SVG 纵向趋势折线图：
 * - 支持有总分量表直接绘制总分轨迹，无总分量表按核心因子切换绘制；
 * - 清晰标出临床临界虚线（Cutoff Line）、数据点数值与危机点高亮。
 */
export function CounselorTrendChart({ trajectory }: CounselorTrendChartProps) {
  const seriesOptions = useMemo(() => {
    const opts: Array<{
      key: string;
      label: string;
      min: number;
      max: number;
      cutoff: number | null;
      getValue: (pt: ScaleTrajectory["points"][number]) => number | null;
    }> = [];

    if (trajectory.hasTotalScore && trajectory.totalRange) {
      opts.push({
        key: "__total__",
        label: "总分",
        min: trajectory.totalRange.min,
        max: trajectory.totalRange.max,
        cutoff: trajectory.clinicalCutoff,
        getValue: (pt) => pt.totalScore,
      });
    }

    for (const f of trajectory.factors) {
      opts.push({
        key: f.key,
        label: f.name,
        min: f.min,
        max: f.max,
        cutoff: f.clinicalCutoff,
        getValue: (pt) =>
          typeof pt.factorScores[f.key] === "number"
            ? pt.factorScores[f.key]!
            : null,
      });
    }

    return opts;
  }, [trajectory]);

  const [selectedKey, setSelectedKey] = useState<string>(
    seriesOptions[0]?.key ?? "__total__"
  );

  const activeSeries =
    seriesOptions.find((o) => o.key === selectedKey) ?? seriesOptions[0];

  if (!trajectory.summary.comparability.comparable && trajectory.points.length) {
    return <div className="overflow-x-auto rounded-md border border-line bg-surface p-3 text-meta">
      <p className="mb-2 text-muted">{trajectory.summary.comparability.warnings.join(" ")}</p>
      <table className="w-full text-left" aria-label="逐次存档计分，不绘制混合口径趋势">
        <thead><tr><th>日期</th><th>版本</th><th>计分单位</th><th>记录总分</th><th>已存原始和</th></tr></thead>
        <tbody>{trajectory.points.map(pt=><tr key={pt.assessmentId} className="border-t border-line">
          <td>{pt.createdAt.slice(0,10)}</td><td>{pt.scaleVersion}</td><td>{pt.scoreUnit}</td>
          <td>{pt.totalScore??"—"}</td><td>{pt.rawSumScore??"未记录"}</td>
        </tr>)}</tbody>
      </table>
    </div>;
  }
  if (!activeSeries || trajectory.points.length === 0) {
    return (
      <p className="rounded-md border border-dashed border-line bg-canvas p-6 text-center text-meta text-muted">
        暂无可绘制的纵向数据点。
      </p>
    );
  }

  const plotted = trajectory.points
    .map((pt, idx) => {
      const value = activeSeries.getValue(pt);
      return value === null ? null : { pt, value, idx };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  if (plotted.length === 0) {
    return (
      <p className="rounded-md border border-dashed border-line bg-canvas p-6 text-center text-meta text-muted">
        该指标暂无有效分值。
      </p>
    );
  }

  // SVG 坐标系常量（响应式 viewBox）
  const width = 680;
  const height = 260;
  const padLeft = 52;
  const padRight = 36;
  const padTop = 26;
  const padBottom = 56;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const yMin = activeSeries.min;
  const yMax = Math.max(activeSeries.max, yMin + 1);
  const ySpan = yMax - yMin;

  const toY = (v: number) => {
    const clamped = Math.max(yMin, Math.min(yMax, v));
    return padTop + ((yMax - clamped) / ySpan) * plotH;
  };

  const toX = (i: number) => {
    if (plotted.length === 1) return padLeft + plotW / 2;
    return padLeft + (i / (plotted.length - 1)) * plotW;
  };

  const coords = plotted.map((item, i) => ({
    ...item,
    x: toX(i),
    y: toY(item.value),
  }));

  const polylinePoints = coords.map((c) => `${c.x},${c.y}`).join(" ");
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((ratio) => {
    const val = Math.round((yMin + ratio * ySpan) * 10) / 10;
    return { val, y: toY(val) };
  });

  const cutoffY =
    activeSeries.cutoff !== null &&
    activeSeries.cutoff >= yMin &&
    activeSeries.cutoff <= yMax
      ? toY(activeSeries.cutoff)
      : null;

  return (
    <div className="space-y-3">
      {/* 指标切换按钮（多维量表或总分+子因子切换） */}
      {seriesOptions.length > 1 && (
        <div className="no-print flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-muted">绘制指标：</span>
          {seriesOptions.map((opt) => {
            const active = opt.key === activeSeries.key;
            return (
              <button
                key={opt.key}
                type="button"
                onClick={() => setSelectedKey(opt.key)}
                className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                  active
                    ? "border-primary bg-tint text-primary"
                    : "border-line bg-canvas text-muted hover:border-primary/40 hover:text-ink"
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      )}

      <div className="overflow-x-auto rounded-md border border-line bg-canvas p-3 sm:p-4">
        <svg
          role="img"
          aria-label={`${trajectory.scaleCode} ${activeSeries.label} 纵向趋势折线图`}
          viewBox={`0 0 ${width} ${height}`}
          className="h-auto w-full min-w-[440px]"
        >
          {/* 背景水平参考网格线与 Y 轴刻度 */}
          {yTicks.map((tick) => (
            <g key={tick.val}>
              <line
                x1={padLeft}
                x2={width - padRight}
                y1={tick.y}
                y2={tick.y}
                stroke="#d5dfe4"
                strokeWidth="1"
              />
              <text
                x={padLeft - 8}
                y={tick.y + 4}
                textAnchor="end"
                fontSize="11"
                fill="#415461"
              >
                {tick.val}
              </text>
            </g>
          ))}

          {/* 临床临界参考虚线（Cutoff Line） */}
          {cutoffY !== null && activeSeries.cutoff !== null && (
            <g>
              <line
                x1={padLeft}
                x2={width - padRight}
                y1={cutoffY}
                y2={cutoffY}
                stroke="#8b1e29"
                strokeWidth="1.5"
                strokeDasharray="6 4"
              />
              <rect
                x={width - padRight - 102}
                y={cutoffY - 19}
                width="102"
                height="16"
                rx="4"
                fill="#fff0f1"
              />
              <text
                x={width - padRight - 51}
                y={cutoffY - 7}
                textAnchor="middle"
                fontSize="10.5"
                fontWeight="600"
                fill="#8b1e29"
              >
                临界参考 {activeSeries.cutoff}
              </text>
            </g>
          )}

          {/* 折线路径 */}
          {coords.length >= 2 && (
            <polyline
              fill="none"
              stroke="#005c59"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              points={polylinePoints}
            />
          )}

          {/* 数据点、数值标注与 X 轴标签 */}
          {coords.map((c) => {
            const pointColor = "#0f5c54";
            const nodeLabel = c.pt.sessionTag
              ? c.pt.sessionTag.slice(0, 8)
              : `第${c.idx + 1}次`;

            return (
              <g key={c.pt.assessmentId}>
                <circle
                  cx={c.x}
                  cy={c.y}
                  r="6"
                  fill={pointColor}
                  stroke="#ffffff"
                  strokeWidth="2.5"
                />
                <text
                  x={c.x}
                  y={Math.max(14, c.y - 11)}
                  textAnchor="middle"
                  fontSize="12"
                  fontWeight="700"
                  fill={pointColor}
                >
                  {c.value}
                </text>
                <text
                  x={c.x}
                  y={height - 28}
                  textAnchor="middle"
                  fontSize="11"
                  fontWeight="600"
                  fill="#192b36"
                >
                  {nodeLabel}
                </text>
                <text
                  x={c.x}
                  y={height - 12}
                  textAnchor="middle"
                  fontSize="10.5"
                  fill="#415461"
                >
                  {shortDate(c.pt.createdAt)}
                </text>
              </g>
            );
          })}
        </svg>

        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
          <span>
            指标：{trajectory.scaleCode} · {activeSeries.label}（量程{" "}
            {activeSeries.min}–{activeSeries.max}
            {activeSeries.cutoff !== null
              ? `，临床临界参考 ${activeSeries.cutoff}`
              : ""}
            ）
          </span>
          <span>
            {trajectory.direction === "POSITIVE"
              ? "方向提示：正向资源量表，分值越高代表资源越充足"
              : trajectory.direction === "NON_CLINICAL"
                ? "方向提示：非临床特质/风格量表，仅展示维度变化"
                : "方向提示：症状/困扰量表，分值越低代表困扰越轻"}
          </span>
        </div>
      </div>
    </div>
  );
}
