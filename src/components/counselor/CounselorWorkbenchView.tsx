"use client";

import React, { useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArchiveRestore,
  ArrowRight,
  ClipboardPlus,
  Plus,
  RefreshCw,
  Search,
  TrendingUp,
} from "lucide-react";
import { EntryNotice } from "@/components/entry/EntryNotice";
import { useEntryDialogKeyboard } from "@/components/entry/use-entry-dialog-keyboard";
import {
  entryListState,
  entryLoadState,
  entrySnapshotTime,
} from "@/components/entry/entry-state";
import ui from "@/components/entry/entry.module.css";
import {
  CLIENT_CASE_STATUS_LABELS,
  type ClientCaseStatus,
  type DeteriorationAlert,
} from "@/lib/counselor-cases";
import { CounselorCreateCaseModal } from "./CounselorCreateCaseModal";
import { CounselorPacketModal } from "./CounselorPacketModal";

export interface CounselorKpi {
  activeCount: number;
  archivedCount: number;
  recentCompletedCount: number;
  urgentCaseCount: number;
  deteriorationAlertCount: number;
}

export interface CounselorCaseSummary {
  id: string;
  caseCode: string;
  alias: string | null;
  status: ClientCaseStatus;
  tags: string[];
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  lastActivityAt: string;
  totalPacketCount: number;
  authorizedAssessmentCount: number;
  highestRiskLevel: string | null;
  highestRiskBadge: "URGENT" | "WATCH" | "NORMAL" | null;
  hasUrgent: boolean;
  hasValidityWarning: boolean;
  hasDeterioration: boolean;
  deteriorationAlerts: DeteriorationAlert[];
  latestAssessment: {
    id: string;
    scaleCode: string;
    scaleName: string | null;
    totalScore: number | null;
    riskLevel: string;
    riskBadge: "URGENT" | "WATCH" | "NORMAL";
    validityFlags: string[];
    sessionTag: string | null;
    submittedAt: string;
  } | null;
}

type Tab = "ACTIVE" | "ARCHIVED";
type StatusFilter = "ALL" | "INTAKE" | "ACTIVE" | "FOLLOW_UP";

export interface CounselorWorkbenchViewProps {
  counselorName: string;
  kpi: CounselorKpi | null;
  cases: readonly CounselorCaseSummary[];
  casesMatchFilter: boolean;
  activeTab: Tab;
  statusFilter: StatusFilter;
  searchQuery: string;
  excludeInvalid: boolean;
  loading: boolean;
  loadError: boolean;
  lastSuccessfulAt: string | null;
  onTabChange: (tab: Tab) => void;
  onStatusFilterChange: (status: StatusFilter) => void;
  onSearchChange: (query: string) => void;
  onExcludeInvalidChange: (value: boolean) => void;
  onReactivateCase: (caseId: string) => Promise<void>;
  onRefresh: () => Promise<void>;
}

const VALIDITY_LABELS: Readonly<Record<string, string>> = {
  TOO_FAST: "作答过快",
  STRAIGHT_LINING: "直线作答",
  INCOMPLETE: "作答不完整",
};

function InfoTags({ item }: { item: CounselorCaseSummary }) {
  return (
    <div className={ui.tags}>
      <span className={ui.meta}>
        {CLIENT_CASE_STATUS_LABELS[item.status] ?? "阶段待核实"}
      </span>
      {item.hasDeterioration && (
        <span className={ui.badge + " " + ui.badgeWarning}>
          <TrendingUp aria-hidden="true" size={13} />
          复测波动
        </span>
      )}
    </div>
  );
}

function CaseRow({
  item,
  busy,
  writeSafe,
  onPacket,
  onReactivate,
}: {
  item: CounselorCaseSummary;
  busy: boolean;
  writeSafe: boolean;
  onPacket: () => void;
  onReactivate: () => void;
}) {
  const archived = item.status === "ARCHIVED";
  const latest = item.latestAssessment;
  const updated = entrySnapshotTime(latest?.submittedAt ?? item.lastActivityAt);
  const href = "/counselor/cases/" + encodeURIComponent(item.id);
  const validityFlags = latest
    ? latest.validityFlags.filter((f) => Boolean(VALIDITY_LABELS[f]))
    : [];

  return (
    <li
      className={
        ui.caseRow + (item.hasDeterioration ? " " + ui.caseRowWarning : "")
      }
    >
      <div className={ui.head}>
        <h3 className={ui.subTitle}>
          <Link href={href} className={ui.link}>
            {item.caseCode}
          </Link>
        </h3>
        <InfoTags item={item} />
      </div>
      {item.alias && <p>{item.alias}</p>}
      <p className={ui.meta}>
        {latest
          ? `最近授权：${latest.scaleCode}${
              latest.totalScore !== null ? `（${latest.totalScore} 分）` : ""
            }${latest.sessionTag ? ` · ${latest.sessionTag}` : ""}`
          : "尚无已授权测评"}
        {updated ? " · " + updated : ""}
      </p>
      <p className={ui.meta}>
        已授权测评 {item.authorizedAssessmentCount} 次 · 施测包{" "}
        {item.totalPacketCount} 个
        {item.tags.length > 0 ? " · 议题：" + item.tags.join(" / ") : ""}
        {archived && item.archivedAt
          ? " · 归档于 " + (entrySnapshotTime(item.archivedAt) ?? "")
          : ""}
      </p>
      {validityFlags.length > 0 && (
        <div className={ui.tags}>
          {validityFlags.map((flag) => (
            <span key={flag} className={ui.badge + " " + ui.badgeWarning}>
              {VALIDITY_LABELS[flag]}
            </span>
          ))}
        </div>
      )}
      {item.deteriorationAlerts[0] && (
        <p className={ui.meta}>复测变化：{item.deteriorationAlerts[0].summary}</p>
      )}
      <div className={ui.tags}>
        <Link
          className={ui.button}
          href={href}
          aria-label={"查看档案 " + item.caseCode}
        >
          查看档案 <ArrowRight aria-hidden="true" size={14} />
        </Link>
        {archived ? (
          <button
            type="button"
            className={ui.quiet}
            disabled={busy || !writeSafe}
            onClick={onReactivate}
          >
            <ArchiveRestore aria-hidden="true" size={14} />
            {busy ? "激活中…" : "重新激活"}
          </button>
        ) : (
          <button
            type="button"
            className={ui.quiet}
            disabled={!writeSafe}
            onClick={onPacket}
          >
            <ClipboardPlus aria-hidden="true" size={14} />
            发起施测包
          </button>
        )}
      </div>
    </li>
  );
}

const STATUS_OPTIONS: readonly [StatusFilter, string][] = [
  ["ALL", "全部"],
  ["INTAKE", "初诊中"],
  ["ACTIVE", "咨询中"],
  ["FOLLOW_UP", "随访期"],
];

export function CounselorWorkbenchView(props: CounselorWorkbenchViewProps) {
  const {
    counselorName,
    kpi,
    cases,
    casesMatchFilter,
    activeTab,
    statusFilter,
    searchQuery,
    excludeInvalid,
    loading,
    loadError,
    lastSuccessfulAt,
    onTabChange,
    onStatusFilterChange,
    onSearchChange,
    onExcludeInvalidChange,
    onReactivateCase,
    onRefresh,
  } = props;
  const [createOpen, setCreateOpen] = useState(false);
  const [packetOpen, setPacketOpen] = useState(false);
  const modalHost = useRef<HTMLDivElement>(null);
  useEntryDialogKeyboard(createOpen || packetOpen, modalHost);
  const [packetDefaultCaseId, setPacketDefaultCaseId] = useState<string>();
  const [packetCaseOptions, setPacketCaseOptions] = useState<
    Array<Pick<CounselorCaseSummary, "id" | "caseCode" | "alias">>
  >([]);
  const [busyCaseId, setBusyCaseId] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const freshness = entryLoadState({
    loading,
    failed: loadError,
    hasSnapshot: Boolean(lastSuccessfulAt),
  });
  const list = entryListState(freshness, cases.length, casesMatchFilter);
  const showCases = list === "ready" || (list === "stale" && cases.length > 0);
  const refreshing = freshness === "loading" || freshness === "refreshing";
  const activeCaseOptions = useMemo(
    () =>
      cases
        .filter((item) => item.status !== "ARCHIVED")
        .map((item) => ({
          id: item.id,
          caseCode: item.caseCode,
          alias: item.alias,
        })),
    [cases]
  );

  function openPacketFor(caseId?: string) {
    setPacketCaseOptions(activeCaseOptions);
    setPacketDefaultCaseId(caseId);
    setPacketOpen(true);
  }

  async function reactivate(item: CounselorCaseSummary) {
    if (busyCaseId || list !== "ready") return;
    setBusyCaseId(item.id);
    setNotice("");
    try {
      await onReactivateCase(item.id);
      setNotice("已重新激活个案 " + item.caseCode + "。");
    } catch {
      setNotice("未确认激活；请刷新并核对个案状态。");
    } finally {
      setBusyCaseId(null);
    }
  }

  return (
    <div className={ui.surface}>
      <main className={ui.wrap}>
        <EntryNotice />
        <header className={ui.workIntro}>
          <div className={ui.head}>
            <div>
              <h1>咨询师工作台</h1>
              <p className={ui.workIntroSub}>
                管理脱敏来访者档案、发起施测包与追踪量表变化。
              </p>
            </div>
            <div className={ui.tags}>
              <span className={ui.meta}>{counselorName}</span>
            </div>
          </div>
        </header>

        <p
          className={notice ? ui.state : ui.visuallyHidden}
          role="status"
          aria-live="polite"
        >
          {notice}
        </p>

        <div className={ui.workGrid}>
          <aside className={ui.stack} aria-label="工作区概况">
            <section className={ui.panel}>
              <div className={ui.head}>
                <h2 className={ui.sectionTitle}>工作区概况</h2>
                <button
                  type="button"
                  className={ui.button}
                  disabled={refreshing}
                  onClick={() => void onRefresh()}
                >
                  <RefreshCw aria-hidden="true" size={14} />
                  刷新
                </button>
              </div>
              {kpi && lastSuccessfulAt ? (
                <>
                  {freshness !== "fresh" && (
                    <p className={ui.meta} style={{ marginTop: "0.5rem" }}>
                      上次读取 ·{" "}
                      {entrySnapshotTime(lastSuccessfulAt) ?? "时间待核实"}
                    </p>
                  )}
                  <dl className={ui.metricList}>
                    <div>
                      <dt>活跃个案</dt>
                      <dd>{kpi.activeCount}</dd>
                    </div>
                    <div>
                      <dt>结案归档</dt>
                      <dd>{kpi.archivedCount}</dd>
                    </div>
                    <div>
                      <dt>近 7 日新答卷</dt>
                      <dd>{kpi.recentCompletedCount}</dd>
                    </div>
                    <div>
                      <dt>复测波动</dt>
                      <dd>{kpi.deteriorationAlertCount}</dd>
                    </div>
                  </dl>
                </>
              ) : (
                <p className={ui.meta} style={{ marginTop: "0.75rem" }}>
                  {loadError ? "暂时无法读取概况数据。" : "正在读取概况…"}
                </p>
              )}
            </section>
          </aside>

          <section
            id="case-list"
            aria-labelledby="case-list-heading"
            className={ui.panel}
          >
            <div className={ui.head}>
              <h2 id="case-list-heading" className={ui.sectionTitle}>
                个案档案
              </h2>
              <div className={ui.tags}>
                <button
                  type="button"
                  className={ui.primary}
                  onClick={() => setCreateOpen(true)}
                >
                  <Plus aria-hidden="true" size={15} />
                  新建个案
                </button>
              </div>
            </div>

            <div className={ui.caseFilters} role="search" aria-label="搜索及筛选个案">
              <div className={ui.head}>
                <div className={ui.tags} role="group" aria-label="个案归档筛选">
                  <button
                    type="button"
                    className={ui.chip}
                    aria-pressed={activeTab === "ACTIVE"}
                    onClick={() => onTabChange("ACTIVE")}
                  >
                    活跃个案
                  </button>
                  <button
                    type="button"
                    className={ui.chip}
                    aria-pressed={activeTab === "ARCHIVED"}
                    onClick={() => onTabChange("ARCHIVED")}
                  >
                    已结案归档
                  </button>
                </div>
                <div className={ui.searchWrap}>
                  <Search aria-hidden="true" size={15} />
                  <input
                    type="search"
                    aria-label="搜索个案"
                    className={ui.searchInput}
                    value={searchQuery}
                    onChange={(e) => onSearchChange(e.target.value)}
                    placeholder="搜编号、备注或标签"
                  />
                </div>
              </div>

              {activeTab === "ACTIVE" && (
                <div className={ui.filterRow} role="group" aria-label="活跃阶段筛选">
                  <span className={ui.filterLabel}>阶段</span>
                  {STATUS_OPTIONS.map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      className={ui.chip}
                      aria-pressed={statusFilter === val}
                      onClick={() => onStatusFilterChange(val)}
                    >
                      {label}
                    </button>
                  ))}
                  <label className={ui.checkRow}>
                    <input
                      type="checkbox"
                      checked={excludeInvalid}
                      onChange={(e) => onExcludeInvalidChange(e.target.checked)}
                    />
                    隐藏作答效度存疑记录
                  </label>
                </div>
              )}
            </div>

            <div aria-live="polite" aria-atomic="true" role="status">
              {list === "loading" && <p className={ui.state}>正在读取个案…</p>}
              {list === "unavailable" && (
                <p className={ui.stateError}>
                  暂时无法读取个案，数量未核实。
                </p>
              )}
              {list === "stale" && (
                <p className={ui.stateStale}>
                  数据未更新；保留上次同一筛选的结果。
                  {cases.length === 0 ? "当前是否为空未核实。" : ""}
                </p>
              )}
              {list === "stale-other-filter" && (
                <p className={ui.stateStale}>
                  当前筛选未能读取；上次结果属于其他筛选，没有在这里混显。
                </p>
              )}
              {list === "empty" && (
                <p className={ui.state}>
                  {activeTab === "ARCHIVED"
                    ? "没有匹配的归档个案。"
                    : "没有匹配的活跃个案。"}
                </p>
              )}
              {list === "ready" && (
                <p className={ui.meta} style={{ marginTop: "0.75rem" }}>
                  共 {cases.length} 个匹配个案
                </p>
              )}
            </div>

            {showCases && (
              <ul className={ui.caseList}>
                {cases.map((item) => (
                  <CaseRow
                    key={item.id}
                    item={item}
                    busy={busyCaseId === item.id}
                    writeSafe={list === "ready"}
                    onPacket={() => openPacketFor(item.id)}
                    onReactivate={() => void reactivate(item)}
                  />
                ))}
              </ul>
            )}
          </section>
        </div>
      </main>

      <div ref={modalHost}>
        <CounselorCreateCaseModal
          open={createOpen}
          onClose={() => setCreateOpen(false)}
          onCreated={async (created) => {
            setNotice("已新建脱敏个案：" + created.caseCode + "。");
            await onRefresh();
          }}
        />
        <CounselorPacketModal
          open={packetOpen}
          cases={packetCaseOptions}
          defaultCaseId={packetDefaultCaseId}
          onClose={() => setPacketOpen(false)}
          onCreated={async (packet) => {
            setNotice(
              "已为 " +
                packet.caseCode +
                " 生成 " +
                packet.scaleCodes.length +
                " 项量表的施测包。"
            );
            await onRefresh();
          }}
        />
      </div>
    </div>
  );
}
