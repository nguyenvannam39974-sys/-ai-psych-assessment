"use client";

import { useState, type FormEvent } from "react";
import { Plus, ShieldCheck, X } from "lucide-react";
import {
  CLIENT_CASE_STATUS_LABELS,
  type ClientCaseStatus,
} from "@/lib/counselor-cases";

const SUGGESTED_TAGS = [
  "情绪困扰",
  "睡眠节律",
  "职场压力",
  "学业适应",
  "人际关系",
  "家庭议题",
  "自我认同",
  "初诊评估",
] as const;

export interface CreatedClientCasePayload {
  id: string;
  caseCode: string;
  alias: string | null;
  status: ClientCaseStatus;
  tags: string[];
}

export interface CounselorCreateCaseModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: (created: CreatedClientCasePayload) => void;
}

export function CounselorCreateCaseModal({
  open,
  onClose,
  onCreated,
}: CounselorCreateCaseModalProps) {
  const [caseCode, setCaseCode] = useState("");
  const [alias, setAlias] = useState("");
  const [status, setStatus] = useState<ClientCaseStatus>("INTAKE");
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [customTag, setCustomTag] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (!open) return null;

  function toggleTag(tag: string) {
    setError("");
    setSelectedTags((prev) => {
      if (prev.includes(tag)) return prev.filter((t) => t !== tag);
      if (prev.length >= 8) {
        setError("议题标签最多添加 8 个。");
        return prev;
      }
      return [...prev, tag];
    });
  }

  function addCustomTag() {
    const trimmed = customTag.trim();
    if (!trimmed) return;
    if (trimmed.length > 16) {
      setError("单个议题标签最长 16 字。");
      return;
    }
    if (!selectedTags.includes(trimmed)) {
      if (selectedTags.length >= 8) {
        setError("议题标签最多添加 8 个。");
        return;
      }
      setSelectedTags((prev) => [...prev, trimmed]);
    }
    setCustomTag("");
    setError("");
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");

    try {
      const res = await fetch("/api/counselor/cases", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(caseCode.trim() ? { caseCode: caseCode.trim() } : {}),
          ...(alias.trim() ? { alias: alias.trim() } : {}),
          status,
          tags: selectedTags,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.message || "创建脱敏个案失败，请检查输入。");
        return;
      }
      setCaseCode("");
      setAlias("");
      setStatus("INTAKE");
      setSelectedTags([]);
      setCustomTag("");
      onCreated(json.clientCase as CreatedClientCasePayload);
      onClose();
    } catch {
      setError("网络请求失败，请稍后重试。");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="新建脱敏来访者档案"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
      onClick={onClose}
    >
      <div
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-md border border-line bg-surface p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-prompt font-semibold text-ink">
              新建脱敏来访者档案
            </h2>
            <p className="mt-1 text-meta text-muted">
              仅记录脱敏编号与非实名议题备注，系统将自动拦截身份证号与手机号。
            </p>
          </div>
          <button
            type="button"
            aria-label="关闭新建个案弹窗"
            onClick={onClose}
            className="rounded-lg p-1.5 text-muted hover:bg-canvas hover:text-ink"
          >
            <X size={18} aria-hidden />
          </button>
        </div>

        <aside className="mt-4 flex items-start gap-2 rounded-md border border-primary/20 bg-tint px-3.5 py-2.5 text-xs leading-5 text-ink">
          <ShieldCheck aria-hidden size={16} className="mt-0.5 shrink-0 text-primary" />
          <span>
            脱敏合规红线：请勿填写来访者真实姓名、身份证号、手机号或临床医学诊断名称。
          </span>
        </aside>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <label className="block text-meta font-medium">
            脱敏编号（可选，留空自动生成 C-YYYY-NNN）
            <input
              type="text"
              maxLength={32}
              value={caseCode}
              onChange={(e) => {
                setCaseCode(e.target.value);
                setError("");
              }}
              placeholder="留空自动生成，如 C-2026-004"
              className="mt-1.5 min-h-11 w-full rounded-lg border border-control bg-surface px-3 text-meta"
            />
          </label>

          <label className="block text-meta font-medium">
            脱敏称呼 / 议题备注（可选，≤ 40 字）
            <input
              type="text"
              maxLength={40}
              value={alias}
              onChange={(e) => {
                setAlias(e.target.value);
                setError("");
              }}
              placeholder="例如：职场压力与睡眠节律调整"
              className="mt-1.5 min-h-11 w-full rounded-lg border border-control bg-surface px-3 text-meta"
            />
          </label>

          <label className="block text-meta font-medium">
            初始档案阶段
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as ClientCaseStatus)}
              className="mt-1.5 min-h-11 w-full rounded-lg border border-control bg-surface px-3 text-meta"
            >
              {(["INTAKE", "ACTIVE", "FOLLOW_UP"] as const).map((st) => (
                <option key={st} value={st}>
                  {CLIENT_CASE_STATUS_LABELS[st]}
                </option>
              ))}
            </select>
          </label>

          <div className="space-y-2">
            <span className="block text-meta font-medium">
              脱敏议题标签（可选，最多 8 个）
            </span>
            <div className="flex flex-wrap gap-1.5">
              {SUGGESTED_TAGS.map((tag) => {
                const active = selectedTags.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => toggleTag(tag)}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                      active
                        ? "border-primary bg-tint text-primary"
                        : "border-line bg-canvas text-muted hover:border-primary/50 hover:text-ink"
                    }`}
                  >
                    {tag}
                  </button>
                );
              })}
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                maxLength={16}
                value={customTag}
                onChange={(e) => setCustomTag(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addCustomTag();
                  }
                }}
                placeholder="输入自定义脱敏标签后点击添加"
                className="min-h-10 flex-1 rounded-lg border border-control bg-surface px-3 text-xs"
              />
              <button
                type="button"
                onClick={addCustomTag}
                className="min-h-10 rounded-lg border border-primary px-3 text-xs font-medium text-primary hover:bg-tint"
              >
                添加
              </button>
            </div>
            {selectedTags.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {selectedTags.map((tag) => (
                  <span
                    key={tag}
                    className="inline-flex items-center gap-1 rounded-md bg-tint px-2 py-0.5 text-xs font-medium text-primary"
                  >
                    {tag}
                    <button
                      type="button"
                      aria-label={`移除标签 ${tag}`}
                      onClick={() => toggleTag(tag)}
                      className="text-primary/70 hover:text-primary"
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          {error && (
            <p role="alert" className="text-meta font-medium text-urgent">
              {error}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-11 rounded-lg border border-control bg-surface px-4 text-meta font-medium text-ink"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-primary px-5 text-meta font-medium text-white disabled:opacity-60"
            >
              <Plus size={16} aria-hidden />
              {busy ? "创建中…" : "创建脱敏档案"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
