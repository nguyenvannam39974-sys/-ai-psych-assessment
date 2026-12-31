"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { DisclaimerBanner } from "@/components/clinical";
import { getOrCreateAnonymousToken } from "@/lib/anonymous-token";
import {
  PersonalReportView,
  type PersonalResult,
} from "@/components/personal/PersonalReportView";
import { DeepPersonalReportView } from "@/components/personal/DeepPersonalReportView";
import type {
  DeepPersonalFacts,
  DeepPersonalReport,
} from "@/lib/ai/deep-report-schema";
import type { RawResponseItem } from "@/lib/raw-responses";
import {
  downloadScaleRawCsv,
  downloadScaleRawJson,
} from "@/lib/raw-data-export";

interface AssessmentDetailResponse {
  id: string;
  reportVersion?: "v1" | "v1.5";
  scaleName?: string;
  date?: string;
  durationSec?: number;
  rawResponseItems?: RawResponseItem[];
  deepReport?: DeepPersonalReport;
  engineFacts?: DeepPersonalFacts;
  report: PersonalResult;
}

export default function PersonalReportPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const id = params?.id ?? "";

  const [data, setData] = useState<AssessmentDetailResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [waiting, setWaiting] = useState<string | null>(null);
  const [retrying, setRetrying] = useState(false);
  const [requestVersion, setRequestVersion] = useState(0);

  useEffect(() => {
    if (!id) return;
    let active = true;

    const controller = new AbortController();
    fetch(`/api/assessments/${encodeURIComponent(id)}`, {
      cache: "no-store",
      signal: controller.signal,
      headers: { "x-anonymous-token": getOrCreateAnonymousToken() },
    })
      .then(async (res) => {
        if (res.status === 202) {
          const queued = (await res.json()) as { reportState: string };
          if (active) setWaiting(queued.reportState);
          return null;
        }
        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          throw new Error(body.message || "未找到该测评报告");
        }
        return res.json() as Promise<AssessmentDetailResponse>;
      })
      .then((payload) => {
        if (active && payload) {
          setData(payload);
          setWaiting(null);
          setError(null);
        }
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : "加载报告失败");
        }
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [id, requestVersion]);

  async function retryBuild() {
    if (retrying) return;
    setRetrying(true);
    setError(null);
    try {
      const res = await fetch(`/api/assessments/${encodeURIComponent(id)}`, {
        method: "POST",
        cache: "no-store",
        headers: { "x-anonymous-token": getOrCreateAnonymousToken() },
      });
      if (!res.ok) throw new Error("暂未重新准备报告，请稍后重试。");
      setRequestVersion((v) => v + 1);
    } catch {
      setWaiting("FAILED");
    } finally {
      setRetrying(false);
    }
  }

  if (error) {
    return (
      <>
        <DisclaimerBanner />
        <main className="mx-auto max-w-2xl px-4 py-16 text-center">
          <div className="rounded-md border border-line bg-surface p-8">
            <h1 className="text-title font-semibold text-ink">暂时无法读取报告</h1>
            <p className="mt-2 text-muted">{error}</p>
            <button
              type="button"
              onClick={() => router.push("/")}
              className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-md bg-primary px-5 font-medium text-white"
            >
              <ArrowLeft aria-hidden size={16} />
              返回量表库
            </button>
          </div>
        </main>
      </>
    );
  }

  if (waiting && !data) {
    return (
      <>
        <DisclaimerBanner />
        <main className="mx-auto max-w-2xl px-4 py-12">
          <h1 className="text-title font-semibold text-ink">答卷已收到</h1>
          <p role="status" className="mt-2 text-muted">
            {waiting === "FAILED"
              ? "本次报告暂未准备好。"
              : "报告仍在准备中。"}
            不需要再填写一次。
          </p>
          <button
            type="button"
            disabled={retrying}
            onClick={() => void retryBuild()}
            className="mt-4 min-h-12 rounded-lg bg-primary px-4 font-medium text-white"
          >
            {retrying ? "正在检查报告" : "检查或重试准备报告"}
          </button>
        </main>
      </>
    );
  }

  if (!data) {
    return (
      <>
        <DisclaimerBanner />
        <main className="mx-auto max-w-2xl px-4 py-12 text-center text-muted">
          正在加载评估报告...
        </main>
      </>
    );
  }

  const exportPayload =
    data.rawResponseItems && data.rawResponseItems.length > 0
      ? {
          assessedAt: data.date ?? data.report.date,
          scaleCode: data.engineFacts?.scale ?? data.report.scale,
          scaleName: data.scaleName ?? data.report.name,
          totalScore:
            data.engineFacts !== undefined
              ? data.engineFacts.totalScore
              : data.report.totalScore,
          position:
            data.engineFacts?.position ??
            ("position" in data.report ? data.report.position : null),
          durationSec: data.durationSec ?? null,
          validityFlags:
            data.engineFacts?.validityFlags ?? data.report.validityFlags,
          subScores:
            data.engineFacts?.factors.map((f) => ({
              name: f.name,
              score: f.score,
              label: f.position,
            })) ??
            data.report.factors?.map((f) => ({
              name: f.name,
              score: f.score,
              label: f.position,
            })),
          rawItems: data.rawResponseItems,
        }
      : null;

  if (data.reportVersion === "v1.5" && data.deepReport && data.engineFacts) {
    return (
      <DeepPersonalReportView
        engineFacts={data.engineFacts}
        report={data.deepReport}
        name={data.scaleName ?? data.report.name}
        date={data.date ?? data.report.date}
        onCatalogAction={() => router.push("/")}
        onDownloadRawCsvAction={
          exportPayload ? () => downloadScaleRawCsv(exportPayload) : undefined
        }
        onDownloadRawJsonAction={
          exportPayload ? () => downloadScaleRawJson(exportPayload) : undefined
        }
      />
    );
  }

  return (
    <PersonalReportView
      report={data.report}
      onCatalogAction={() => router.push("/")}
      onDownloadRawCsvAction={
        exportPayload ? () => downloadScaleRawCsv(exportPayload) : undefined
      }
      onDownloadRawJsonAction={
        exportPayload ? () => downloadScaleRawJson(exportPayload) : undefined
      }
    />
  );
}
