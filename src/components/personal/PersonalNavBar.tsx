"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Settings } from "lucide-react";
import type { PublicAiSettings } from "@/lib/ai/runtime-config";
import { AiSettingsModal } from "@/components/settings/AiSettingsModal";

const NAV_ITEMS = [
  {
    href: "/",
    label: "量表库",
    match: (p: string) =>
      p === "/" || p.startsWith("/assess") || p.startsWith("/report"),
  },
  {
    href: "/counselor",
    label: "咨询师工作台",
    match: (p: string) => p.startsWith("/counselor"),
  },
] as const;

export function PersonalNavBar() {
  const pathname = usePathname() ?? "/";
  const flushTop = pathname === "/" || pathname === "/counselor";
  const counselorSubpage =
    pathname.startsWith("/counselor/") && pathname !== "/counselor";

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [aiStatus, setAiStatus] = useState<{
    active: boolean;
    label: string;
  } | null>(null);

  useEffect(() => {
    let mounted = true;
    fetch("/api/settings/ai", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: PublicAiSettings | null) => {
        if (!mounted || !data) return;
        setAiStatus({
          active: data.effectiveActive,
          label: data.effectiveActive
            ? data.effectiveSource === "CUSTOM_API"
              ? `独立 API · ${data.effectiveModel ?? "已启用"}`
              : `默认模型 · ${data.effectiveModel ?? "已启用"}`
            : "本地模板",
        });
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  const containerClass = flushTop
    ? "mx-auto flex max-w-[74rem] min-w-0 flex-wrap items-center justify-between gap-4 px-4 py-3 sm:px-9"
    : counselorSubpage
      ? "mx-auto flex max-w-6xl min-w-0 flex-wrap items-center justify-between gap-4 px-4 py-3 sm:px-7"
      : "mx-auto flex max-w-5xl min-w-0 flex-wrap items-center justify-between gap-4 px-4 py-3 sm:px-8";

  return (
    <>
      <header
        className={
          flushTop
            ? "no-print border-b border-line bg-surface"
            : "no-print mt-8 border-b border-line bg-surface"
        }
      >
        <div className={containerClass}>
          <Link
            href="/"
            className="inline-flex items-center gap-2.5 text-body font-semibold tracking-tight text-ink hover:text-primary"
          >
            <svg
              aria-hidden="true"
              width="20"
              height="20"
              viewBox="0 0 20 20"
              fill="none"
              className="shrink-0 text-primary"
            >
              <rect
                x="2"
                y="2"
                width="16"
                height="16"
                rx="3"
                stroke="currentColor"
                strokeWidth="1.6"
              />
              <path
                d="M6 12.5L8.8 9.2L11.4 11.4L14.5 7.2"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            心尺 · 咨询测评
          </Link>

          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            <nav
              aria-label="主导航"
              className="flex min-w-0 flex-wrap items-center gap-1"
            >
              {NAV_ITEMS.map(({ href, label, match }) => {
                const active = match(pathname);
                return (
                  <Link
                    key={href}
                    href={href}
                    aria-current={active ? "page" : undefined}
                    className={`inline-flex min-h-10 items-center rounded-md px-3 py-1.5 text-meta font-medium transition-colors ${
                      active
                        ? "bg-tint text-primary"
                        : "text-muted hover:text-ink"
                    }`}
                  >
                    {label}
                  </Link>
                );
              })}
            </nav>

            <span
              aria-hidden="true"
              className="mx-1 hidden h-4 w-px bg-line sm:inline-block"
            />

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              title={
                aiStatus
                  ? `外部模型设置（当前：${aiStatus.label}）`
                  : "外部模型设置"
              }
              aria-label="外部模型 API 设置"
              className="inline-flex min-h-10 items-center gap-1.5 rounded-md border border-line bg-canvas px-3 py-1.5 text-meta font-medium text-ink transition-colors hover:border-primary hover:bg-tint hover:text-primary"
            >
              <Settings aria-hidden="true" size={15} />
              <span>模型设置</span>
              {aiStatus && (
                <span
                  aria-hidden="true"
                  className={`h-2 w-2 rounded-full ${
                    aiStatus.active ? "bg-primary" : "bg-control"
                  }`}
                />
              )}
            </button>
          </div>
        </div>
      </header>

      <AiSettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        onSaved={(next) => {
          setAiStatus({
            active: next.effectiveActive,
            label: next.effectiveActive
              ? next.effectiveSource === "CUSTOM_API"
                ? `独立 API · ${next.effectiveModel ?? "已启用"}`
                : `默认模型 · ${next.effectiveModel ?? "已启用"}`
              : "本地模板",
          });
        }}
      />
    </>
  );
}
