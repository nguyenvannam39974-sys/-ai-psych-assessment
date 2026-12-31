"use client";

import { useEffect, useId, useRef, type KeyboardEvent } from "react";

type Props<T extends string | number> = {
  current: number;
  total: number;
  prompt: string;
  options: readonly { id: T; label: string }[];
  value: T | null;
  onAnswerAction: (id: T) => void;
  disabled?: boolean;
};

/** 选项右侧的可视化强度标尺（SVG 精准绘制，把纯文字选择变成直观程度感知） */
function IntensityBars({
  index,
  count,
  selected,
}: {
  index: number;
  count: number;
  selected: boolean;
}) {
  // 2 选 1（如 是/否）或超过 7 项不绘制阶梯条
  if (count < 3 || count > 7) return null;
  const level = index + 1;
  const barW = 5;
  const gap = 3;
  const svgW = count * barW + (count - 1) * gap;
  const svgH = 18;
  return (
    <svg
      aria-hidden="true"
      width={svgW}
      height={svgH}
      viewBox={`0 0 ${svgW} ${svgH}`}
      className="shrink-0"
    >
      {Array.from({ length: count }).map((_, step) => {
        const active = step < level;
        const barH = 5 + Math.round(((step + 1) / count) * 12);
        const x = step * (barW + gap);
        const y = svgH - barH;
        const fill = active
          ? selected
            ? "#0f5c54"
            : "#8da19d"
          : "#e0dfd8";
        return (
          <rect
            key={step}
            x={x}
            y={y}
            width={barW}
            height={barH}
            rx={1}
            fill={fill}
          />
        );
      })}
    </svg>
  );
}

export function QuestionCard<T extends string | number>({
  current,
  total,
  prompt,
  options,
  value,
  onAnswerAction,
  disabled = false,
}: Props<T>) {
  const name = useId();
  const group = useRef<HTMLFieldSetElement>(null);
  const valid =
    Number.isSafeInteger(total) &&
    Number.isSafeInteger(current) &&
    current >= 1 &&
    current <= total &&
    options.length > 0 &&
    new Set(options.map((o) => o.id)).size === options.length;

  useEffect(() => {
    if (valid && !disabled && document.activeElement === document.body) {
      group.current?.focus({ preventScroll: true });
    }
  }, [current, valid, disabled]);

  if (!valid) {
    return <p role="alert">题目信息不完整，请暂停作答并联系测评负责人。</p>;
  }

  // 支持数字键 1-7 快速作答（适配 WHO-5 / MSPSS / SWLS 等 6-7 级量表）
  function handleKey(e: KeyboardEvent<HTMLFieldSetElement>) {
    if (
      disabled ||
      e.defaultPrevented ||
      e.repeat ||
      e.nativeEvent.isComposing ||
      e.altKey ||
      e.ctrlKey ||
      e.metaKey ||
      e.shiftKey ||
      !/^[1-7]$/.test(e.key)
    ) {
      return;
    }
    if (
      e.target !== e.currentTarget &&
      !(e.target instanceof HTMLInputElement && e.target.name === name)
    ) {
      return;
    }
    const radio =
      e.currentTarget.querySelectorAll<HTMLInputElement>("input")[
        Number(e.key) - 1
      ];
    if (!radio) return;
    e.preventDefault();
    radio.focus();
    radio.click();
  }

  return (
    <section className="mx-auto w-full max-w-2xl rounded-md border border-line bg-surface px-5 py-6 sm:px-9 sm:py-9">
      {/* 顶部进度标尺：短量表用分段刻度，长量表用连续标尺 */}
      <div className="flex items-center justify-between gap-3 text-meta">
        <span aria-live="polite" className="font-semibold text-primary tabular-nums">
          {current} / {total}
        </span>
        <span className="text-xs text-muted tabular-nums">
          {Math.round((current / total) * 100)}%
        </span>
      </div>

      {total <= 20 ? (
        <div
          role="progressbar"
          aria-label="当前题号"
          aria-valuemin={1}
          aria-valuemax={total}
          aria-valuenow={current}
          className="mt-2.5 flex gap-1"
        >
          {Array.from({ length: total }).map((_, idx) => (
            <span
              key={idx}
              className={`h-1.5 flex-1 rounded-[1px] transition-colors ${
                idx + 1 < current
                  ? "bg-primary/55"
                  : idx + 1 === current
                    ? "bg-primary"
                    : "bg-line"
              }`}
            />
          ))}
        </div>
      ) : (
        <div
          role="progressbar"
          aria-label="当前题号"
          aria-valuemin={1}
          aria-valuemax={total}
          aria-valuenow={current}
          className="mt-2.5 h-1.5 overflow-hidden rounded-[2px] bg-line"
        >
          <div
            className="h-full bg-primary transition-all"
            style={{ width: `${(current / total) * 100}%` }}
          />
        </div>
      )}

      {/* 题干与可视化选项区：与顶部进度拉开清晰距离 */}
      <fieldset
        ref={group}
        tabIndex={-1}
        disabled={disabled}
        onKeyDown={handleKey}
        className="mt-8 min-w-0 outline-none"
      >
        <legend className="mb-6 w-full text-prompt font-semibold leading-snug wrap-anywhere sm:text-title">
          {prompt}
        </legend>

        <div className="space-y-2.5">
          {options.map(({ id, label }, i) => {
            const selected = value === id;
            return (
              <label
                key={`${typeof id}:${id}`}
                className={`flex min-h-14 items-center gap-3.5 rounded-md border px-4 py-3 transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary has-disabled:cursor-not-allowed has-enabled:cursor-pointer ${
                  selected
                    ? "border-primary bg-tint text-ink"
                    : "border-line bg-surface text-ink hover:border-control"
                }`}
              >
                <input
                  type="radio"
                  name={name}
                  value={id}
                  checked={selected}
                  onChange={() => onAnswerAction(id)}
                  className="size-4 shrink-0 accent-primary"
                />
                <span className="min-w-0 flex-1 text-body wrap-anywhere">
                  {label}
                </span>
                <IntensityBars
                  index={i}
                  count={options.length}
                  selected={selected}
                />
                {i < 7 && (
                  <kbd
                    aria-hidden="true"
                    className="hidden min-w-6 rounded border border-line bg-canvas px-1.5 py-0.5 text-center font-mono text-xs text-muted tabular-nums sm:block"
                  >
                    {i + 1}
                  </kbd>
                )}
              </label>
            );
          })}
        </div>
      </fieldset>
    </section>
  );
}
