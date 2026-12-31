"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import type { ScaleCode } from "@/engine";
import { DisclaimerBanner } from "@/components/clinical";
import {
  CounselorAssessmentDetailView,
  type ClinicalProfessionalReport,
  type CounselorFactorScoreItem,
  type CounselorScl90Summary,
} from "@/components/counselor/CounselorAssessmentDetailView";
import type { RawResponseItem } from "@/lib/raw-responses";

interface SubScoreDto {
  key: string;
  name: string;
  score: number;
  label: string;
}

interface CounselorAssessmentApiResponse {
  id: string;
  scaleCode: ScaleCode;
  scaleVersion?: string;
  scaleName: string;
  isNonClinical?: boolean;
  totalScore: number | null;
  rawSumScore?: number | null;
  scoreUnit?: string | null;
  totalRange?: { min: number; max: number; reference?: number } | null;
  subScores: SubScoreDto[];
  riskLevel: string;
  riskBadge: "URGENT" | "WATCH" | "NORMAL";
  sessionTag?: string | null;
  clientCase?: {
    id: string;
    caseCode: string;
    alias: string | null;
    status: string;
  } | null;
  validity: {
    durationSec: number;
    flags: ("INCOMPLETE" | "TOO_FAST" | "STRAIGHT_LINING")[];
  };
  submittedAt: string;
  student: {
    maskedName: string;
    maskedStudentNo: string;
  };
  batch: {
    title: string;
    accessCode: string;
    mode?: string;
    caseRef?: string | null;
  } | null;
  engineFacts?: {
    scale: string;
    totalScore: number | null;
    position: string | null;
    factors: Array<{
      key?: string;
      name: string;
      score: number | null;
      min: number;
      max: number;
      position: string;
      focus?: boolean;
      whatItMeasures?: string;
    }>;
    scl90?: CounselorScl90Summary;
    validityInterpretation?: string;
  } | null;
  rawResponseItems?: RawResponseItem[];
  deepTeacherReport?: (ClinicalProfessionalReport & {
    score?: { position?: string | null };
    validityInterpretation?: string;
  }) | null;
  teacherReportFallbackNotice?: string;
}

function buildFallbackValidityText(flags: string[]): string {
  if (!flags.length) {
    return "作答完整、耗时合理且未见连续直线勾选，本次作答过程效度基本可信。";
  }
  return `本次作答存在效度复核提示（${flags.join("、")}），建议会谈时结合来访者真实状态与原卷进一步核实。`;
}

export default function CounselorAssessmentDetailPage() {
  const params = useParams<{ id: string }>();
  const assessmentId = params?.id ?? "";

  const [loading, setLoading] = useState(true);
  const [forbidden, setForbidden] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [detail, setDetail] = useState<CounselorAssessmentApiResponse | null>(
    null
  );

  const loadAssessment = useCallback(async () => {
    if (!assessmentId) return;
    const res = await fetch(
      `/api/counselor/assessments/${encodeURIComponent(assessmentId)}`,
      { cache: "no-store" }
    );
    if (res.status === 403) {
      setForbidden(true);
      setLoading(false);
      return;
    }
    if (res.status === 404) {
      setNotFound(true);
      setLoading(false);
      return;
    }
    if (res.ok) {
      const json = (await res.json()) as CounselorAssessmentApiResponse;
      setDetail(json);
      setForbidden(false);
      setNotFound(false);
    }
    setLoading(false);
  }, [assessmentId]);

  useEffect(() => {
    loadAssessment();
  }, [loadAssessment]);

  const backHref = detail?.clientCase?.id
    ? `/counselor/cases/${encodeURIComponent(detail.clientCase.id)}`
    : "/counselor";
  const backLabel = detail?.clientCase?.caseCode
    ? `返回个案档案 ${detail.clientCase.caseCode}`
    : "返回咨询师工作台";

  return (
    <div className="min-h-screen bg-canvas">
      <DisclaimerBanner />
      <header className="no-print border-b border-line bg-surface">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-7">
          <Link
            href={backHref}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-md border border-line bg-canvas px-3 text-meta font-medium text-ink hover:border-primary hover:text-primary"
          >
            <ArrowLeft aria-hidden size={16} />
            {backLabel}
          </Link>
          <span className="text-meta text-muted">
            {detail?.sessionTag ? `${detail.sessionTag} · ` : ""}
            {detail?.scaleName ?? "评估报告与原始答卷"}
            {detail?.scoreUnit ? ` · ${detail.scoreUnit}` : ""}
          </span>
        </div>
      </header>

      {loading ? (
        <main className="mx-auto max-w-4xl px-4 py-16 text-center text-muted">
          正在加载单次测评报告…
        </main>
      ) : forbidden ? (
        <CounselorAssessmentDetailView authorized={false} />
      ) : notFound || !detail ? (
        <main className="mx-auto max-w-xl px-4 py-16 text-center">
          <div className="rounded-md border border-line bg-surface p-8">
            <h1 className="text-title font-semibold text-ink">
              未找到该次测评记录
            </h1>
            <p className="mt-2 text-muted">请返回档案页重新选择测评。</p>
          </div>
        </main>
      ) : (
        (() => {
          const preferredReport = detail.deepTeacherReport ?? null;
          const position =
            preferredReport?.score?.position ??
            detail.engineFacts?.position ??
            detail.riskLevel;
          const validityInterpretation =
            preferredReport?.validityInterpretation ??
            detail.engineFacts?.validityInterpretation ??
            buildFallbackValidityText(detail.validity.flags);

          const factorScores: CounselorFactorScoreItem[] =
            detail.engineFacts?.factors && detail.engineFacts.factors.length > 0
              ? detail.engineFacts.factors.map((f) => ({
                  key: f.key,
                  name: f.name,
                  score: f.score,
                  min: f.min,
                  max: f.max,
                  position: f.position,
                  focus: f.focus,
                  whatItMeasures: f.whatItMeasures,
                }))
              : detail.subScores.map((s) => ({
                  key: s.key,
                  name: s.name,
                  score: s.score,
                  position: s.label,
                }));

          return (
            <CounselorAssessmentDetailView
              authorized
              maskedId={
                detail.clientCase?.caseCode ||
                detail.batch?.caseRef ||
                detail.student.maskedStudentNo
              }
              sessionLabel={
                detail.sessionTag ||
                detail.clientCase?.alias ||
                detail.batch?.title ||
                "个体咨询测评"
              }
              scale={detail.scaleCode}
              scaleName={detail.scaleName}
              isNonClinical={detail.isNonClinical === true}
              assessedAt={detail.submittedAt.replace("T", " ").slice(0, 16)}
              durationSeconds={detail.validity.durationSec}
              totalScore={detail.totalScore}
              position={position}
              totalRange={detail.totalRange ?? null}
              scl90={detail.engineFacts?.scl90 ?? null}
              factorScores={factorScores}
              rawResponseItems={detail.rawResponseItems ?? []}
              caseRef={
                detail.clientCase?.caseCode ?? detail.batch?.caseRef ?? null
              }
              validity={detail.validity.flags}
              validityInterpretation={validityInterpretation}
              fallbackNotice={detail.teacherReportFallbackNotice ?? null}
              report={preferredReport}
            />
          );
        })()
      )}
    </div>
  );
}
