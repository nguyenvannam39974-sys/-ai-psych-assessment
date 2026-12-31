"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  CounselorWorkbenchView,
  type CounselorCaseSummary,
  type CounselorKpi,
} from "@/components/counselor/CounselorWorkbenchView";

interface CounselorCasesApiResponse {
  kpi: CounselorKpi;
  count: number;
  cases: CounselorCaseSummary[];
}

function hasVerifiedKpi(input: CounselorKpi | undefined): input is CounselorKpi {
  return Boolean(
    input &&
      [
        input.activeCount,
        input.archivedCount,
        input.recentCompletedCount,
        input.urgentCaseCount,
        input.deteriorationAlertCount,
      ].every((n) => Number.isInteger(n) && n >= 0)
  );
}

export default function CounselorWorkbenchPage() {
  const [counselorName, setCounselorName] = useState("本地心理咨询师");

  const [activeTab, setActiveTab] = useState<"ACTIVE" | "ARCHIVED">("ACTIVE");
  const [statusFilter, setStatusFilter] = useState<
    "ALL" | "INTAKE" | "ACTIVE" | "FOLLOW_UP"
  >("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [excludeInvalid, setExcludeInvalid] = useState(false);

  const [loading, setLoading] = useState(true);
  const [kpi, setKpi] = useState<CounselorKpi | null>(null);
  const [cases, setCases] = useState<CounselorCaseSummary[]>([]);
  const [loadError, setLoadError] = useState(false);
  const [lastSuccessfulAt, setLastSuccessfulAt] = useState<string | null>(null);
  const [lastSuccessfulFilter, setLastSuccessfulFilter] = useState<
    string | null
  >(null);
  const queryGeneration = useRef(0);

  const filter = new URLSearchParams({ tab: activeTab });
  if (activeTab === "ACTIVE" && statusFilter !== "ALL") {
    filter.set("status", statusFilter);
  }
  if (searchQuery.trim()) filter.set("search", searchQuery.trim());
  if (excludeInvalid) filter.set("excludeInvalid", "true");
  const filterKey = filter.toString();

  const loadCases = useCallback(async () => {
    const generation = ++queryGeneration.current;
    setLoading(true);
    setLoadError(false);
    try {
      const res = await fetch("/api/counselor/cases?" + filterKey, {
        cache: "no-store",
      });
      if (generation !== queryGeneration.current) return;
      if (!res.ok) throw new Error("case list unavailable");
      const json = (await res.json()) as CounselorCasesApiResponse;
      if (generation !== queryGeneration.current) return;
      if (!hasVerifiedKpi(json.kpi) || !Array.isArray(json.cases)) {
        throw new Error("case list unavailable");
      }
      setKpi(json.kpi);
      setCases(json.cases);
      setLastSuccessfulAt(new Date().toISOString());
      setLastSuccessfulFilter(filterKey);
    } catch {
      if (generation === queryGeneration.current) setLoadError(true);
    } finally {
      if (generation === queryGeneration.current) setLoading(false);
    }
  }, [filterKey]);

  useEffect(() => {
    let active = true;
    fetch("/api/counselor/auth", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((json: { counselor?: { name?: string } } | null) => {
        if (active && json?.counselor?.name) {
          setCounselorName(json.counselor.name);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    loadCases();
  }, [loadCases]);

  async function handleReactivateCase(caseId: string) {
    const res = await fetch(
      `/api/counselor/cases/${encodeURIComponent(caseId)}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "ACTIVE" }),
      }
    );
    if (!res.ok) throw new Error("case reenabling unconfirmed");
    await loadCases();
  }

  return (
    <CounselorWorkbenchView
      counselorName={counselorName}
      kpi={kpi}
      cases={cases}
      casesMatchFilter={lastSuccessfulFilter === filterKey}
      activeTab={activeTab}
      statusFilter={statusFilter}
      searchQuery={searchQuery}
      excludeInvalid={excludeInvalid}
      loading={loading}
      loadError={loadError}
      lastSuccessfulAt={lastSuccessfulAt}
      onTabChange={(next) => {
        setActiveTab(next);
        setStatusFilter("ALL");
      }}
      onStatusFilterChange={setStatusFilter}
      onSearchChange={setSearchQuery}
      onExcludeInvalidChange={setExcludeInvalid}
      onReactivateCase={handleReactivateCase}
      onRefresh={loadCases}
    />
  );
}
