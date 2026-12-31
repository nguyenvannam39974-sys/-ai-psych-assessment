"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  ArrowRight,
  CalendarClock,
  Check,
  ClipboardPlus,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  FileText,
  GitCompare,
  LineChart,
  Lock,
  NotebookPen,
  Printer,
  QrCode,
  Send,
  TrendingUp,
} from "lucide-react";
import { DisclaimerBanner } from "@/components/clinical/DisclaimerBanner";
import { RiskAndValidityBadges } from "@/components/clinical/RiskAndValidityBadges";
import {
  CLIENT_CASE_STATUS_LABELS,
  SESSION_TAG_SUGGESTIONS,
  type ClientCaseStatus,
  type DeteriorationAlert,
} from "@/lib/counselor-cases";
import type {
  CaseAnalyticsResult,
  TrendStatusCode,
} from "@/lib/counselor-analytics";
import {
  CounselorPacketModal,
  CounselorQrModal,
} from "./CounselorPacketModal";
import { CounselorTrendChart } from "./CounselorTrendChart";
import { CounselorItemDiffPanel } from "./CounselorItemDiffPanel";
import { downloadScaleRawCsv } from "@/lib/raw-data-export";

export interface CounselorNoteDto {
  id: string;
  clientCaseId: string;
  assessmentId: string | null;
  sessionTag: string | null;
  authorId?: string | null;
  authorName?: string | null;
  content: string;
  createdAt: string;
  assessment: {
    id: string;
    scaleCode: string;
    sessionTag: string | null;
    submittedAt: string;
  } | null;
}

export interface CounselorCaseDetailData {
  clientCase: {
    id: string;
    caseCode: string;
    alias: string | null;
    status: ClientCaseStatus;
    tags: string[];
    archivedAt: string | null;
    createdAt: string;
    updatedAt: string;
  };
  deteriorationAlerts: DeteriorationAlert[];
  analytics: CaseAnalyticsResult;
  notes: CounselorNoteDto[];
  packets: Array<{
    id: string;
    title: string;
    accessCode: string;
    sessionTag: string | null;
    status: string;
    scaleCodes: string[];
    packetLink: string;
    completedCount: number;
    scaleProgress: Array<{
      scaleCode: string;
      completed: boolean;
      consentShareToTeacher: boolean | null;
      assessmentId: string | null;
      riskBadge: "URGENT" | "WATCH" | "NORMAL" | null;
      submittedAt: string | null;
    }>;
    createdAt: string;
  }>;
  assessments: Array<{
    id: string;
    scaleCode: string;
    scaleName: string;
    scaleShortName: string;
    hasTotalScore: boolean;
    isNonClinical: boolean;
    totalScore: number | null;
    subScores: Array<{ key: string; name: string; score: number; label: string }>;
    position: string;
    riskLevel: string;
    riskBadge: "URGENT" | "WATCH" | "NORMAL";
    crisisFlag: boolean;
    durationSec: number;
    validityFlags: string[];
    sessionTag: string | null;
    batch: { id: string; accessCode: string; title: string } | null;
    answers: Record<string, number>;
    submittedAt: string;
  }>;
}

export interface CounselorCaseDetailViewProps {
  data: CounselorCaseDetailData;
  onPatchCase: (payload: {
    status?: ClientCaseStatus;
    alias?: string | null;
    tags?: string[];
  }) => Promise<string | null>;
  onRefresh: () => Promise<void>;
}

const STATUS_BADGE_CLASS: Readonly<Record<ClientCaseStatus, string>> = {
  INTAKE: "bg-mild-bg text-mild",
  ACTIVE: "bg-tint text-primary",
  FOLLOW_UP: "bg-moderate-bg text-moderate",
  ARCHIVED: "bg-canvas text-muted border border-line",
};

const TREND_BADGE_CLASS: Readonly<Record<TrendStatusCode, string>> = {
  SIGNIFICANT_IMPROVEMENT: "bg-normal-bg text-normal",
  MILD_IMPROVEMENT: "bg-tint text-primary",
  STABLE: "bg-canvas text-muted border border-line",
  WORSENED: "bg-urgent-bg text-urgent",
  DIMENSION_SHIFT: "bg-mild-bg text-mild",
  SINGLE_BASELINE: "bg-canvas text-muted border border-line",
  INCOMPARABLE:"bg-canvas text-muted border border-line",
};

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  return iso.replace("T", " ").slice(0, 16);
}

export function CounselorCaseDetailView({
  data,
  onPatchCase,
  onRefresh,
}: CounselorCaseDetailViewProps) {
  const {
    clientCase,
    deteriorationAlerts,
    analytics,
    notes,
    packets,
    assessments,
  } = data;
  const isArchived = clientCase.status === "ARCHIVED";

  const [activeTab, setActiveTab] = useState<"ANALYTICS" | "TIMELINE" | "NOTES">(
    "ANALYTICS"
  );
  const [selectedTrajectoryScale, setSelectedTrajectoryScale] = useState<string>(
    analytics.trajectories[0]?.scaleCode ?? ""
  );

  const [packetModalOpen, setPacketModalOpen] = useState(false);
  const [qrTarget, setQrTarget] = useState<{
    title: string;
    sessionTag: string | null;
    url: string;
  } | null>(null);
  const [editingMeta, setEditingMeta] = useState(false);
  const [aliasDraft, setAliasDraft] = useState(clientCase.alias ?? "");
  const [tagsDraft, setTagsDraft] = useState(clientCase.tags.join("，"));
  const [busyAction, setBusyAction] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");

  // 会谈简记录入表单状态
  const [noteContent, setNoteContent] = useState("");
  const [noteSessionTag, setNoteSessionTag] = useState("");
  const [noteAssessmentId, setNoteAssessmentId] = useState("");
  const [noteBusy, setNoteBusy] = useState(false);
  const [noteError, setNoteError] = useState("");
  // 打印默认不含会谈简记，确保脱敏最小化
  const [exportPreviewOpen, setExportPreviewOpen] = useState(false);

  const activeTrajectory =
    analytics.trajectories.find(
      (t) => t.scaleCode === selectedTrajectoryScale
    ) ??
    analytics.trajectories[0] ??
    null;

  function fullPacketUrl(path: string): string {
    if (typeof window === "undefined") return path;
    return `${window.location.origin}${path}`;
  }

  async function copyUrl(path: string, label: string) {
    const url = fullPacketUrl(path);
    try {
      await navigator.clipboard.writeText(url);
      setStatusMessage(`已复制「${label}」专属施测链接。`);
    } catch {
      setStatusMessage(`自动复制受限，请手动复制：${url}`);
    }
  }

  async function handleStatusChange(nextStatus: ClientCaseStatus) {
    if (busyAction || nextStatus === clientCase.status) return;
    setBusyAction(true);
    setErrorMessage("");
    setStatusMessage("");
    try {
      const err = await onPatchCase({ status: nextStatus });
      if (err) {
        setErrorMessage(err);
      } else {
        setStatusMessage(
          nextStatus === "ARCHIVED"
            ? `已将 ${clientCase.caseCode} 结案归档。`
            : `已更新档案状态为「${CLIENT_CASE_STATUS_LABELS[nextStatus]}」。`
        );
      }
    } finally {
      setBusyAction(false);
    }
  }

  async function handleSaveMeta(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busyAction) return;
    setBusyAction(true);
    setErrorMessage("");
    setStatusMessage("");
    const parsedTags = tagsDraft
      .split(/[,，、\s]+/)
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 8);
    try {
      const err = await onPatchCase({
        alias: aliasDraft.trim() || null,
        tags: parsedTags,
      });
      if (err) {
        setErrorMessage(err);
      } else {
        setEditingMeta(false);
        setStatusMessage("已更新脱敏备注与议题标签。");
      }
    } finally {
      setBusyAction(false);
    }
  }

  async function handleCreateNote(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (noteBusy || isArchived) return;
    const trimmed = noteContent.trim();
    if (!trimmed) {
      setNoteError("请输入脱敏会谈简记正文。");
      return;
    }
    setNoteBusy(true);
    setNoteError("");
    setStatusMessage("");
    try {
      const res = await fetch(
        `/api/counselor/cases/${encodeURIComponent(clientCase.id)}/notes`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            content: trimmed,
            ...(noteSessionTag.trim()
              ? { sessionTag: noteSessionTag.trim() }
              : {}),
            ...(noteAssessmentId ? { assessmentId: noteAssessmentId } : {}),
          }),
        }
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNoteError(json.message || "保存会谈简记失败，请检查输入。");
        return;
      }
      setNoteContent("");
      setNoteSessionTag("");
      setNoteAssessmentId("");
      setStatusMessage("已保存脱敏会谈简记。");
      await onRefresh();
    } catch {
      setNoteError("网络请求失败，请稍后重试。");
    } finally {
      setNoteBusy(false);
    }
  }

  function handleDownloadAssessmentRaw(
    item: CounselorCaseDetailData["assessments"][number]
  ) {
    const filename = downloadScaleRawCsv({
      caseCode: clientCase.caseCode,
      sessionTag: item.sessionTag,
      assessedAt: formatDateTime(item.submittedAt),
      scaleCode: item.scaleCode,
      scaleName: item.scaleName,
      totalScore: item.totalScore,
      position: item.position,
      durationSec: item.durationSec,
      validityFlags: item.validityFlags,
      subScores: item.subScores,
      answers: item.answers,
    });
    setStatusMessage(`已下载 ${item.scaleCode} 原始逐题数据：${filename}`);
  }

  function handleExportCsv() {
    setExportPreviewOpen(false);
    window.location.href = `/api/counselor/cases/${encodeURIComponent(
      clientCase.id
    )}/export?format=csv`;
  }

  function handlePrintDossier() {
    window.print();
  }

  return (
    <div className="min-h-screen bg-canvas text-ink tabular-nums">
      <div className="no-print">
        <DisclaimerBanner />
      </div>

      {/* 打印专用脱敏卷宗抬头 */}
      <div className="print-only border-b border-line px-6 py-4 text-xs text-muted">
        <p className="text-body font-semibold text-ink">
          心理咨询师脱敏个案测量卷宗 · {clientCase.caseCode}
        </p>
        <p className="mt-1">
          导出提示：本卷宗仅含脱敏编号与经来访者授权共享的标准化自评统计数据，不构成临床医学诊断，请妥善保管并遵守保密伦理。
        </p>
      </div>

      <header className="no-print border-b border-line bg-surface">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-7">
          <Link
            href="/counselor"
            className="inline-flex min-h-10 items-center gap-1.5 rounded-md border border-line bg-canvas px-3 text-meta font-medium text-ink hover:border-primary hover:text-primary"
          >
            <ArrowLeft aria-hidden size={16} />
            返回咨询师工作台
          </Link>
          <span className="text-meta text-muted">
            个案测量档案 · {clientCase.caseCode}
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-7">
        {/* 1. 顶部个案统计摘要条与操作栏 */}
        <section className="rounded-md border border-line bg-surface p-5 sm:p-6 space-y-4">
          <div className="flex flex-col gap-4">
            <div className="space-y-2 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-title font-semibold text-ink">
                  {clientCase.caseCode}
                </h1>
                <span
                  className={`rounded px-2 py-0.5 text-xs font-semibold ${STATUS_BADGE_CLASS[clientCase.status]}`}
                >
                  {CLIENT_CASE_STATUS_LABELS[clientCase.status]}
                </span>
                {isArchived && (
                  <span className="rounded border border-line bg-canvas px-2 py-0.5 text-xs text-muted">
                    只读归档 · {formatDateTime(clientCase.archivedAt)}
                  </span>
                )}
              </div>

              {!editingMeta ? (
                <>
                  <p className="text-body text-ink">
                    {clientCase.alias || "未填写脱敏备注（点击右侧编辑补充）"}
                  </p>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                    {clientCase.tags.map((tag) => (
                      <span
                        key={tag}
                        className="rounded-md border border-line bg-canvas px-2 py-0.5 text-ink"
                      >
                        #{tag}
                      </span>
                    ))}
                    <span>建档：{formatDateTime(clientCase.createdAt)}</span>
                    <span>已授权测评：{assessments.length} 次</span>
                    <span>已测量表：{analytics.trajectories.length} 套</span>
                    <span>会谈简记：{notes.length} 条</span>
                  </div>
                </>
              ) : (
                <form
                  onSubmit={handleSaveMeta}
                  className="no-print mt-2 grid gap-3 rounded-md border border-line bg-canvas p-4 sm:grid-cols-2"
                >
                  <label className="block text-xs font-medium text-ink">
                    脱敏备注（≤ 40 字，严禁身份证/手机号）
                    <input
                      type="text"
                      maxLength={40}
                      value={aliasDraft}
                      onChange={(e) => setAliasDraft(e.target.value)}
                      className="mt-1 min-h-10 w-full rounded-lg border border-control bg-surface px-3 text-meta"
                    />
                  </label>
                  <label className="block text-xs font-medium text-ink">
                    脱敏议题标签（用逗号分隔，最多 8 个）
                    <input
                      type="text"
                      value={tagsDraft}
                      onChange={(e) => setTagsDraft(e.target.value)}
                      placeholder="情绪困扰，睡眠节律"
                      className="mt-1 min-h-10 w-full rounded-lg border border-control bg-surface px-3 text-meta"
                    />
                  </label>
                  <div className="sm:col-span-2 flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingMeta(false)}
                      className="min-h-9 rounded-lg border border-control bg-surface px-3 text-xs font-medium text-ink"
                    >
                      取消
                    </button>
                    <button
                      type="submit"
                      disabled={busyAction}
                      className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-primary px-4 text-xs font-medium text-white disabled:opacity-50"
                    >
                      <Check size={14} aria-hidden />
                      保存脱敏信息
                    </button>
                  </div>
                </form>
              )}
            </div>

            {/* 操作区（打印时自动隐藏）：主次分明，去掉冗余开关 */}
            <div className="no-print flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
              <div className="flex flex-wrap items-center gap-2">
                {!isArchived ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setPacketModalOpen(true)}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-md bg-primary px-3.5 text-xs font-medium text-white hover:opacity-95"
                    >
                      <ClipboardPlus aria-hidden size={15} />
                      发起复测包
                    </button>

                    <select
                      aria-label="切换个案阶段"
                      value={clientCase.status}
                      disabled={busyAction}
                      onChange={(e) =>
                        handleStatusChange(e.target.value as ClientCaseStatus)
                      }
                      className="min-h-10 rounded-md border border-control bg-surface px-3 text-xs font-medium"
                    >
                      <option value="INTAKE">初诊中</option>
                      <option value="ACTIVE">咨询中</option>
                      <option value="FOLLOW_UP">随访期</option>
                    </select>

                    <button
                      type="button"
                      onClick={() => {
                        setAliasDraft(clientCase.alias ?? "");
                        setTagsDraft(clientCase.tags.join("，"));
                        setEditingMeta((v) => !v);
                      }}
                      className="inline-flex min-h-10 items-center gap-1 rounded-md border border-line bg-canvas px-3 text-xs text-ink hover:border-primary"
                    >
                      <Edit3 aria-hidden size={14} />
                      编辑备注
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => handleStatusChange("ACTIVE")}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-md bg-primary px-4 text-xs font-medium text-white hover:opacity-95 disabled:opacity-50"
                  >
                    <ArchiveRestore aria-hidden size={15} />
                    重新激活个案
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setExportPreviewOpen((v) => !v)}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-md border border-line bg-surface px-3 text-xs font-medium text-muted hover:border-primary hover:text-primary"
                >
                  <Download aria-hidden size={15} />
                  导出 CSV
                </button>
                <button
                  type="button"
                  onClick={handlePrintDossier}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-md border border-line bg-surface px-3 text-xs font-medium text-muted hover:border-primary hover:text-primary"
                >
                  <Printer aria-hidden size={15} />
                  打印 / PDF
                </button>
                {!isArchived && (
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => handleStatusChange("ARCHIVED")}
                    className="inline-flex min-h-10 items-center gap-1 rounded-md border border-line bg-surface px-3 text-xs font-medium text-muted hover:border-urgent/50 hover:text-urgent disabled:opacity-50"
                  >
                    <Archive aria-hidden size={14} />
                    结案归档
                  </button>
                )}
              </div>
            </div>
          </div>

          {statusMessage && (
            <p
              role="status"
              className="no-print rounded-md border border-primary/25 bg-tint px-4 py-2 text-meta font-medium text-primary"
            >
              {statusMessage}
            </p>
          )}
          {errorMessage && (
            <p
              role="alert"
              className="no-print rounded-md border border-urgent/30 bg-urgent-bg px-4 py-2 text-meta font-medium text-urgent"
            >
              {errorMessage}
            </p>
          )}

          {exportPreviewOpen && (
            <aside className="no-print rounded-md border border-primary/30 bg-tint/40 p-4 text-xs space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <strong className="text-ink">
                  导出前字段范围核对（数据最小化预览）
                </strong>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setExportPreviewOpen(false)}
                    className="rounded-lg border border-control bg-surface px-2.5 py-1 text-muted"
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    onClick={handleExportCsv}
                    className="rounded-lg bg-primary px-3 py-1 font-medium text-white"
                  >
                    确认下载脱敏 CSV
                  </button>
                </div>
              </div>
              <p className="text-muted">
                <strong>包含字段：</strong>
                脱敏编号、测量节点、测评时间、量表、总分/主要因子分、风险档、危机标记、效度提示、客观变化事实（共{" "}
                {assessments.length} 条已授权记录）。
              </p>
              <p className="text-muted">
                <strong>严格排除：</strong>
                姓名/身份证/手机号、个案备注（alias）、自由文本会谈简记（防间接身份识别）、原始逐题答案及未授权/已撤回记录。
              </p>
            </aside>
          )}

          {deteriorationAlerts.length > 0 && (
            <aside className="border-l-3 border-moderate bg-moderate-bg/60 p-4 space-y-1">
              <p className="flex items-center gap-1.5 text-meta font-semibold text-moderate">
                <TrendingUp aria-hidden size={17} />
                同量表复测分值变化提示
              </p>
              <ul className="list-disc pl-5 text-xs leading-5 text-ink">
                {deteriorationAlerts.map((alert) => (
                  <li key={`${alert.scaleCode}-${alert.latestDate}`}>
                    {alert.summary}
                  </li>
                ))}
              </ul>
            </aside>
          )}
        </section>

        {/* 三大专业工作区标签切换栏 */}
        <nav
          role="tablist"
          aria-label="个案档案专业工作区"
          className="no-print flex flex-wrap gap-1.5 rounded-md border border-line bg-surface p-1.5"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "ANALYTICS"}
            onClick={() => setActiveTab("ANALYTICS")}
            className={`inline-flex min-h-10 items-center gap-1.5 rounded-lg px-4 text-meta font-medium transition ${
              activeTab === "ANALYTICS"
                ? "bg-primary text-white"
                : "text-ink hover:bg-canvas"
            }`}
          >
            <LineChart aria-hidden size={16} />
            统计总览与纵向曲线
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "TIMELINE"}
            onClick={() => setActiveTab("TIMELINE")}
            className={`inline-flex min-h-10 items-center gap-1.5 rounded-lg px-4 text-meta font-medium transition ${
              activeTab === "TIMELINE"
                ? "bg-primary text-white"
                : "text-ink hover:bg-canvas"
            }`}
          >
            <GitCompare aria-hidden size={16} />
            历次测评与原卷对比（{assessments.length}）
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "NOTES"}
            onClick={() => setActiveTab("NOTES")}
            className={`inline-flex min-h-10 items-center gap-1.5 rounded-md px-4 text-meta font-medium transition ${
              activeTab === "NOTES"
                ? "bg-primary text-white"
                : "text-ink hover:bg-canvas"
            }`}
          >
            <NotebookPen aria-hidden size={16} />
            会谈简记（{notes.length}）
          </button>
        </nav>

        {/* ================= 标签页一：统计总览与纵向曲线 ================= */}
        <div
          className={
            activeTab === "ANALYTICS" ? "space-y-6" : "hidden print:block space-y-6"
          }
        >
          {/* 纵向趋势折线图与初末变化统计卡 */}
          <section className="rounded-md border border-line bg-surface p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="flex items-center gap-2 text-prompt font-semibold text-ink">
                  <LineChart aria-hidden size={20} className="text-primary" />
                  纵向趋势与初末测变化统计
                </h2>
                <p className="mt-0.5 text-xs text-muted">
                  确定性引擎计算，仅纳入已授权共享且完整作答的记录
                  {analytics.excludedIncompleteCount > 0
                    ? `（已自动排除 ${analytics.excludedIncompleteCount} 条未完成答卷）`
                    : ""}
                  。
                </p>
              </div>

              {analytics.trajectories.length > 0 && (
                <div className="no-print flex flex-wrap gap-1.5">
                  {analytics.trajectories.map((t) => {
                    const active =
                      t.scaleCode === activeTrajectory?.scaleCode;
                    return (
                      <button
                        key={t.scaleCode}
                        type="button"
                        onClick={() => setSelectedTrajectoryScale(t.scaleCode)}
                        className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                          active
                            ? "border-primary bg-primary text-white"
                            : "border-line bg-canvas text-ink hover:border-primary/50"
                        }`}
                      >
                        {t.scaleCode}（{t.points.length} 次）
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {!activeTrajectory ? (
              <div className="rounded-md border border-dashed border-line bg-canvas px-4 py-10 text-center">
                <p className="text-body font-medium text-ink">
                  暂无可统计的完整已授权测评记录
                </p>
                <p className="mt-1 text-meta text-muted">
                  发起施测包并在来访者授权提交后，此处将自动呈现纵向曲线与初末测变化统计。
                </p>
              </div>
            ) : (
              <>
                {/* 初末测变化统计卡 */}
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <article className="rounded-md border border-line bg-canvas p-4">
                    <p className="text-xs text-muted">
                      基线初测（{formatDateTime(activeTrajectory.summary.firstDate).slice(0, 10)}）
                    </p>
                    <p className="mt-1.5 text-title font-semibold text-ink">
                      {activeTrajectory.summary.firstScore !== null
                        ? `${activeTrajectory.summary.firstScore} 分`
                        : "分维度计分"}
                    </p>
                    <p className="mt-0.5 text-xs text-muted">
                      {activeTrajectory.points[0]?.sessionTag || "首次有效基线"}
                    </p>
                  </article>

                  <article className="rounded-md border border-line bg-canvas p-4">
                    <p className="text-xs text-muted">
                      最近一次（{formatDateTime(activeTrajectory.summary.latestDate).slice(0, 10)}）
                    </p>
                    <p className="mt-1.5 text-title font-semibold text-primary">
                      {activeTrajectory.summary.latestScore !== null
                        ? `${activeTrajectory.summary.latestScore} 分`
                        : "分维度计分"}
                    </p>
                    <p className="mt-0.5 text-xs text-muted">
                      {activeTrajectory.points[
                        activeTrajectory.points.length - 1
                      ]?.sessionTag || "最新测量"}
                    </p>
                  </article>

                  <article className="rounded-md border border-line bg-canvas p-4">
                    <p className="text-xs text-muted">绝对分差 Δ / 变化率</p>
                    <p className="mt-1.5 text-title font-semibold text-ink">
                      {activeTrajectory.summary.delta !== null
                        ? `${activeTrajectory.summary.delta > 0 ? "+" : ""}${activeTrajectory.summary.delta}`
                        : "见下方分因子"}
                    </p>
                    <p className="mt-0.5 text-xs text-muted">
                      {activeTrajectory.summary.changePercent !== null
                        ? `较基线 ${activeTrajectory.summary.changePercent > 0 ? "+" : ""}${activeTrajectory.summary.changePercent}%`
                        : `累计有效测量 ${activeTrajectory.summary.count} 次`}
                    </p>
                  </article>

                  <article className="rounded-md border border-line bg-canvas p-4">
                    <p className="text-xs text-muted">变化趋势参考</p>
                    <div className="mt-2">
                      <span
                        className={`inline-block rounded-md px-2.5 py-1 text-xs font-semibold ${
                          TREND_BADGE_CLASS[activeTrajectory.summary.trendStatus]
                        }`}
                      >
                        {activeTrajectory.summary.clinicalLabel}
                      </span>
                    </div>
                    <p className="mt-1.5 text-[11px] leading-4 text-muted">
                      临界参考：{activeTrajectory.summary.cutoffTransitionLabel}
                    </p>
                  </article>
                </div>

                {/* 仅在量表版本或单位存在差异时给出轻量提醒，平时不再铺陈冗长免责说明 */}
                {!activeTrajectory.summary.comparability.comparable && (
                  <div
                    role="alert"
                    className="border-l-3 border-moderate bg-moderate-bg/60 px-3 py-2 text-xs text-moderate"
                  >
                    <strong>版本 / 单位可比性提示：</strong>
                    {activeTrajectory.summary.comparability.warnings.join(" ")}
                  </div>
                )}

                {/* 无总分量表（如 DASS-21 / IPIP-50 / ERQ / ECR-12）分因子初末变化明细 */}
                {!activeTrajectory.hasTotalScore &&
                  activeTrajectory.summary.factorSummaries.length > 0 && (
                    <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                      {activeTrajectory.summary.factorSummaries.map((fs) => (
                        <div
                          key={fs.key}
                          className="rounded-md border border-line bg-canvas p-3 text-xs space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <strong className="text-ink">{fs.name}</strong>
                            <span
                              className={`rounded px-1.5 py-0.5 font-medium ${TREND_BADGE_CLASS[fs.trendStatus]}`}
                            >
                              {fs.trendLabel}
                            </span>
                          </div>
                          <p className="text-muted">
                            {fs.firstScore} →{" "}
                            <strong className="text-ink">{fs.latestScore}</strong>{" "}
                            （Δ {fs.delta === null ? "不计算" : fs.delta > 0 ? `+${fs.delta}` : fs.delta}
                            {fs.changePercent !== null
                              ? `，${fs.changePercent > 0 ? "+" : ""}${fs.changePercent}%`
                              : ""}
                            ）
                          </p>
                        </div>
                      ))}
                    </div>
                  )}

                {/* 纯前端 SVG 纵向折线图 */}
                <CounselorTrendChart
                  key={activeTrajectory.scaleCode}
                  trajectory={activeTrajectory}
                />
              </>
            )}
          </section>

          {/* 跨量表最新状态快照 */}
          <section className="rounded-md border border-line bg-surface p-5 sm:p-6 space-y-4">
            <h2 className="text-prompt font-semibold text-ink">
              跨量表最新状态快照（{analytics.latestSnapshots.length} 套已测量表）
            </h2>
            {analytics.latestSnapshots.length === 0 ? (
              <p className="text-meta text-muted">暂无跨量表快照数据。</p>
            ) : (
              <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                {analytics.latestSnapshots.map((snap) => (
                  <article
                    key={snap.scaleCode}
                    className="flex flex-col justify-between gap-3 rounded-md border border-line bg-canvas p-4"
                  >
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono text-xs text-muted">
                          {snap.scaleCode}
                        </span>
                        <span
                          className={`rounded px-2 py-0.5 text-[11px] font-semibold ${TREND_BADGE_CLASS[snap.trendStatus]}`}
                        >
                          {snap.trendLabel}
                        </span>
                      </div>
                      <h3 className="text-meta font-semibold text-ink">
                        {snap.scaleName}
                      </h3>
                      <div className="flex flex-wrap items-baseline gap-2">
                        <strong className="text-prompt text-primary">
                          {snap.totalScore !== null
                            ? `${snap.totalScore} 分`
                            : "分维度评估"}
                        </strong>
                        {snap.clinicalCutoff !== null && (
                          <span className="text-xs text-muted">
                            参考临界 {snap.clinicalCutoff}
                          </span>
                        )}
                      </div>
                      {snap.topFactorText && (
                        <p className="text-xs text-muted">
                          主要维度：{snap.topFactorText}
                        </p>
                      )}
                      {snap.validityFlags.some(
                        (f) => f === "TOO_FAST" || f === "STRAIGHT_LINING"
                      ) && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <RiskAndValidityBadges
                            risk="NORMAL"
                            validity={snap.validityFlags.filter(
                              (f): f is "TOO_FAST" | "STRAIGHT_LINING" =>
                                f === "TOO_FAST" || f === "STRAIGHT_LINING"
                            )}
                          />
                        </div>
                      )}
                      <p className="text-xs text-muted">
                        共测 {snap.measurementCount} 次 · 最近{" "}
                        {snap.sessionTag ? `${snap.sessionTag} · ` : ""}
                        {formatDateTime(snap.assessedAt)}
                      </p>
                    </div>

                    <div className="no-print flex items-center gap-2">
                      <Link
                        href={`/counselor/assessments/${encodeURIComponent(snap.assessmentId)}`}
                        className="inline-flex min-h-9 flex-1 items-center justify-center gap-1 rounded-md border border-primary bg-surface px-3 text-xs font-semibold text-primary hover:bg-tint"
                      >
                        查看报告
                        <ArrowRight aria-hidden size={13} />
                      </Link>
                      {(() => {
                        const matchedAssessment = assessments.find(
                          (a) => a.id === snap.assessmentId
                        );
                        if (!matchedAssessment) return null;
                        return (
                          <button
                            type="button"
                            onClick={() =>
                              handleDownloadAssessmentRaw(matchedAssessment)
                            }
                            title={`下载 ${snap.scaleCode} 原始逐题 CSV`}
                            className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-md border border-control bg-surface px-2.5 text-xs font-medium text-ink hover:border-primary hover:text-primary"
                          >
                            <Download aria-hidden size={13} />
                            原始数据
                          </button>
                        );
                      })()}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* ================= 标签页二：历次测评与原卷对比 ================= */}
        <div
          className={
            activeTab === "TIMELINE" ? "space-y-6" : "hidden print:block space-y-6"
          }
        >
          {/* 同量表历次原卷逐题对比面板 */}
          <CounselorItemDiffPanel
            assessments={assessments}
            defaultItemDiffs={analytics.defaultItemDiffs}
          />

          {/* 历次已授权测评时间线 */}
          <section className="rounded-md border border-line bg-surface p-5 sm:p-6 space-y-4">
            <div>
              <h2 className="flex items-center gap-2 text-prompt font-semibold">
                <CalendarClock aria-hidden size={20} className="text-primary" />
                历次已授权测评时间线（{assessments.length} 次）
              </h2>
              <p className="mt-0.5 text-meta text-muted">
                严格仅展示来访者明确勾选授权共享的测评记录；点击任意记录即可查看咨询师专业视角 V1.5 深度报告与原始逐题答卷。
              </p>
            </div>

            {assessments.length === 0 ? (
              <div className="rounded-md border border-dashed border-line bg-canvas px-4 py-10 text-center">
                <p className="text-body font-medium text-ink">
                  该档案暂无已授权测评记录
                </p>
              </div>
            ) : (
              <ol className="relative space-y-3 border-l-2 border-line pl-4 sm:pl-6">
                {assessments.map((item) => {
                  return (
                    <li
                      key={item.id}
                      className="relative rounded-md border border-line bg-canvas/70 p-4 transition hover:border-primary/40"
                    >
                      <span
                        aria-hidden
                        className="absolute -left-[23px] sm:-left-[31px] top-5 size-2.5 rounded-full border-2 border-surface bg-primary"
                      />
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1.5 min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            {item.sessionTag && (
                              <span className="rounded bg-tint px-2 py-0.5 text-xs font-semibold text-primary">
                                {item.sessionTag}
                              </span>
                            )}
                            <span className="font-mono text-xs text-muted">
                              {item.scaleCode}
                            </span>
                            <strong className="text-body text-ink">
                              {item.scaleName}
                            </strong>
                            {item.validityFlags.some(
                              (f) => f === "TOO_FAST" || f === "STRAIGHT_LINING"
                            ) && (
                              <RiskAndValidityBadges
                                risk="NORMAL"
                                validity={item.validityFlags.filter(
                                  (f): f is "TOO_FAST" | "STRAIGHT_LINING" =>
                                    f === "TOO_FAST" || f === "STRAIGHT_LINING"
                                )}
                              />
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-meta text-muted">
                            <span>
                              得分：
                              <strong className="text-ink">
                                {item.totalScore !== null
                                  ? `${item.totalScore} 分`
                                  : item.hasTotalScore
                                    ? "不完整未计总分"
                                    : "分维度计分（无合算总分）"}
                              </strong>
                            </span>
                            {item.position && <span>分段：{item.position}</span>}
                            <span>耗时：{item.durationSec} 秒</span>
                            <span>时间：{formatDateTime(item.submittedAt)}</span>
                          </div>

                          {item.subScores.length > 0 && (
                            <div className="flex flex-wrap gap-1.5 pt-0.5">
                              {item.subScores.slice(0, 6).map((sub) => (
                                <span
                                  key={sub.key}
                                  className="rounded bg-surface px-2 py-0.5 text-xs text-muted border border-line"
                                >
                                  {sub.name}：{sub.score}（{sub.label}）
                                </span>
                              ))}
                            </div>
                          )}
                        </div>

                        <div className="no-print flex shrink-0 flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleDownloadAssessmentRaw(item)}
                            className="inline-flex min-h-10 items-center gap-1.5 rounded-md border border-control bg-surface px-3 text-xs font-medium text-ink hover:border-primary hover:text-primary"
                          >
                            <Download aria-hidden size={14} />
                            下载原始数据
                          </button>
                          <Link
                            href={`/counselor/assessments/${encodeURIComponent(item.id)}`}
                            className="inline-flex min-h-10 items-center gap-1.5 rounded-md bg-primary px-3.5 text-xs font-semibold text-white hover:opacity-95"
                          >
                            <FileText aria-hidden size={14} />
                            深度报告与原始答卷
                            <ArrowRight aria-hidden size={14} />
                          </Link>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
          </section>

          {/* 已发起的施测包与链接管理 */}
          <section className="no-print rounded-md border border-line bg-surface p-5 sm:p-6 space-y-4">
            <h2 className="text-prompt font-semibold text-ink">
              已发起的施测包（{packets.length} 个）
            </h2>
            {packets.length === 0 ? (
              <p className="text-meta text-muted">
                尚未向该个案发起过施测包。
              </p>
            ) : (
              <div className="space-y-3">
                {packets.map((pkt) => (
                  <article
                    key={pkt.id}
                    className="rounded-md border border-line bg-canvas p-4 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          {pkt.sessionTag && (
                            <span className="rounded bg-tint px-2 py-0.5 text-xs font-semibold text-primary">
                              {pkt.sessionTag}
                            </span>
                          )}
                          <strong className="text-meta text-ink">
                            {pkt.title}
                          </strong>
                          <span className="text-xs text-muted">
                            口令：{pkt.accessCode}
                          </span>
                        </div>
                        <p className="text-xs text-muted">
                          量表：{pkt.scaleCodes.join(" → ")} · 已完成{" "}
                          {pkt.completedCount}/{pkt.scaleCodes.length} 套 · 创建于{" "}
                          {formatDateTime(pkt.createdAt)}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            copyUrl(pkt.packetLink, pkt.sessionTag || pkt.title)
                          }
                          className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-primary bg-surface px-3 text-xs font-medium text-primary hover:bg-tint"
                        >
                          <Copy size={13} aria-hidden />
                          复制链接
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setQrTarget({
                              title: pkt.title,
                              sessionTag: pkt.sessionTag,
                              url: fullPacketUrl(pkt.packetLink),
                            })
                          }
                          className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-control bg-surface px-3 text-xs font-medium text-ink hover:border-primary hover:text-primary"
                        >
                          <QrCode size={13} aria-hidden />
                          二维码
                        </button>
                        <a
                          href={pkt.packetLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-control bg-surface px-3 text-xs font-medium text-ink hover:border-primary hover:text-primary"
                        >
                          <ExternalLink size={13} aria-hidden />
                          前测页
                        </a>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* ================= 标签页三：会谈简记与危机留痕 ================= */}
        <div
          className={
            activeTab === "NOTES" ? "space-y-6" : "hidden print:block space-y-6"
          }
        >
          {/* 脱敏会谈简记录入区 */}
          <section className="no-print rounded-md border border-line bg-surface p-5 sm:p-6 space-y-4">
            <h2 className="flex items-center gap-2 text-prompt font-semibold text-ink">
              <NotebookPen aria-hidden size={20} className="text-primary" />
              新增脱敏会谈简记
            </h2>

            {isArchived ? (
              <div
                role="status"
                className="flex items-center gap-2.5 rounded-md border border-line bg-canvas p-4 text-meta text-muted"
              >
                <Lock aria-hidden size={18} className="shrink-0 text-muted" />
                <span>
                  该个案已结案归档，会谈简记当前处于<strong>只读状态</strong>。点击顶部「重新激活个案」后可新增记录。
                </span>
              </div>
            ) : (
              <form onSubmit={handleCreateNote} className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block text-xs font-medium text-ink">
                    关联本次测评节点（可选）
                    <select
                      value={noteAssessmentId}
                      onChange={(e) => setNoteAssessmentId(e.target.value)}
                      className="mt-1 min-h-10 w-full rounded-lg border border-control bg-surface px-3 text-meta"
                    >
                      <option value="">不关联特定单次测评</option>
                      {assessments.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.sessionTag ? `${a.sessionTag} · ` : ""}
                          {a.scaleCode}（{formatDateTime(a.submittedAt)}）
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block text-xs font-medium text-ink">
                    会谈 / 测量节点标签（可选，≤ 40 字）
                    <input
                      type="text"
                      maxLength={40}
                      value={noteSessionTag}
                      onChange={(e) => {
                        setNoteSessionTag(e.target.value);
                        setNoteError("");
                      }}
                      placeholder="如：T2 第6次会谈简记"
                      className="mt-1 min-h-10 w-full rounded-lg border border-control bg-surface px-3 text-meta"
                    />
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs text-muted">快捷节点：</span>
                  {SESSION_TAG_SUGGESTIONS.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => setNoteSessionTag(tag)}
                      className="rounded-md border border-line bg-canvas px-2 py-0.5 text-xs text-muted hover:border-primary/40 hover:text-ink"
                    >
                      {tag}
                    </button>
                  ))}
                </div>

                <label className="block text-xs font-medium text-ink">
                  脱敏会谈简记正文（≤ 1000 字，严禁填写来访者姓名、身份证号或手机号）
                  <textarea
                    rows={4}
                    maxLength={1000}
                    value={noteContent}
                    onChange={(e) => {
                      setNoteContent(e.target.value);
                      setNoteError("");
                    }}
                    placeholder="记录本次会谈核心议题、情绪/功能变化观察、工作假设及下次会谈重点（请严格保持脱敏）…"
                    className="mt-1.5 w-full rounded-md border border-control bg-surface p-3 text-meta leading-6"
                  />
                </label>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs text-muted">
                    {noteContent.length} / 1000 字
                  </span>
                  <button
                    type="submit"
                    disabled={noteBusy}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-primary px-4 text-meta font-medium text-white disabled:opacity-50"
                  >
                    <Send aria-hidden size={15} />
                    {noteBusy ? "保存中…" : "保存脱敏简记"}
                  </button>
                </div>

                {noteError && (
                  <p role="alert" className="text-meta font-medium text-urgent">
                    {noteError}
                  </p>
                )}
              </form>
            )}
          </section>

          {/* 历史脱敏会谈简记列表（打印时自动隐藏以保护脱敏最小化） */}
          <section className="no-print rounded-md border border-line bg-surface p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-prompt font-semibold text-ink">
                历史会谈简记（{notes.length} 条 · 咨询师本人记录）
              </h2>
              <span className="text-xs text-muted">
                不发往外部 AI 模型 · 默认不纳入 CSV 与打印卷宗
              </span>
            </div>
            {notes.length === 0 ? (
              <p className="text-meta text-muted">暂无历史会谈简记。</p>
            ) : (
              <ul className="space-y-3">
                {notes.map((n) => (
                  <li
                    key={n.id}
                    className="rounded-md border border-line bg-canvas p-4 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        {n.sessionTag && (
                          <span className="rounded bg-tint px-2 py-0.5 font-semibold text-primary">
                            {n.sessionTag}
                          </span>
                        )}
                        {n.assessment && (
                          <Link
                            href={`/counselor/assessments/${encodeURIComponent(n.assessment.id)}`}
                            className="no-print rounded border border-line bg-surface px-2 py-0.5 text-primary hover:underline"
                          >
                            关联：{n.assessment.scaleCode}
                          </Link>
                        )}
                      </div>
                      <span className="text-muted">
                        {formatDateTime(n.createdAt)}
                      </span>
                    </div>
                    <p className="whitespace-pre-line text-meta leading-6 text-ink">
                      {n.content}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </main>

      <CounselorPacketModal
        open={packetModalOpen}
        cases={[
          {
            id: clientCase.id,
            caseCode: clientCase.caseCode,
            alias: clientCase.alias,
          },
        ]}
        lockedCaseId={clientCase.id}
        onClose={() => setPacketModalOpen(false)}
        onCreated={async (pkt) => {
          setStatusMessage(
            `已发起新施测包（${pkt.scaleCodes.join("、")}），口令 ${pkt.accessCode}。`
          );
          await onRefresh();
        }}
      />

      {qrTarget && (
        <CounselorQrModal
          title={qrTarget.title}
          caseCode={clientCase.caseCode}
          sessionTag={qrTarget.sessionTag}
          url={qrTarget.url}
          onClose={() => setQrTarget(null)}
        />
      )}
    </div>
  );
}
