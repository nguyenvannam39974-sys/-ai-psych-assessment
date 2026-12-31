"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { DisclaimerBanner } from "@/components/clinical/DisclaimerBanner";
import {
  CounselorCaseDetailView,
  type CounselorCaseDetailData,
} from "@/components/counselor/CounselorCaseDetailView";
import type { ClientCaseStatus } from "@/lib/counselor-cases";

export default function CounselorCaseDetailPage() {
  const params = useParams<{ id: string }>();
  const caseId = params?.id ?? "";

  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [data, setData] = useState<CounselorCaseDetailData | null>(null);

  const loadDetail = useCallback(async () => {
    if (!caseId) return;
    const res = await fetch(
      `/api/counselor/cases/${encodeURIComponent(caseId)}`,
      { cache: "no-store" }
    );
    if (res.status === 404) {
      setNotFound(true);
      setLoading(false);
      return;
    }
    if (res.ok) {
      const json = (await res.json()) as CounselorCaseDetailData;
      setData(json);
      setNotFound(false);
    }
    setLoading(false);
  }, [caseId]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  async function handlePatchCase(payload: {
    status?: ClientCaseStatus;
    alias?: string | null;
    tags?: string[];
  }): Promise<string | null> {
    const res = await fetch(
      `/api/counselor/cases/${encodeURIComponent(caseId)}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }
    );
    if (!res.ok) {
      const errJson = await res.json().catch(() => ({}));
      return errJson.message || "更新个案档案失败，请检查输入。";
    }
    await loadDetail();
    return null;
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-canvas">
        <DisclaimerBanner />
        <main className="mx-auto max-w-4xl px-4 py-20 text-center text-muted">
          正在加载脱敏来访者档案…
        </main>
      </div>
    );
  }

  if (notFound || !data) {
    return (
      <div className="min-h-screen bg-canvas">
        <DisclaimerBanner />
        <main className="mx-auto max-w-xl px-4 py-20 text-center">
          <div className="rounded-2xl border border-line bg-surface p-8 space-y-4">
            <h1 className="text-title font-semibold text-ink">
              未找到该来访者档案
            </h1>
            <p className="text-meta text-muted">
              请返回心理咨询师工作台重新选择个案。
            </p>
            <Link
              href="/counselor"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-primary px-4 text-meta font-medium text-white"
            >
              <ArrowLeft aria-hidden size={16} />
              返回咨询师工作台
            </Link>
          </div>
        </main>
      </div>
    );
  }

  return (
    <CounselorCaseDetailView
      data={data}
      onPatchCase={handlePatchCase}
      onRefresh={loadDetail}
    />
  );
}
