"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  School,
} from "lucide-react";
import {
  DisclaimerBanner,
  QuestionCard,
} from "@/components/clinical";
import { getOrCreateAnonymousToken } from "@/lib/anonymous-token";
import {
  computeAutoAdvanceTarget,
  createAssessmentEventUid,
  getMissingQuestionIndices,
} from "@/lib/assess-helpers";
import type {
  ItemResponseStatus,
  ScaleItemStatesMetadata,
} from "@/lib/asq-protocol";
import {
  loadPacketSession,
  markPacketScaleCompleted,
} from "@/lib/packet-session";

interface ScaleOptionDto {
  value: number;
  label: string;
}

interface ScaleItemDto {
  index: number;
  prompt: string;
  options: ScaleOptionDto[];
}

interface ScaleDetailDto {
  code: string;
  name: string;
  shortName: string;
  description: string;
  timeframePrompt: string;
  itemCount: number;
  estimatedMinutes: number;
  items: ScaleItemDto[];
}

function AssessWorkspace() {
  const params = useParams<{ code: string }>();
  const searchParams = useSearchParams();
  const router = useRouter();

  const rawCode = params?.code ? decodeURIComponent(params.code) : "";
  const batchAccessCode = searchParams.get("batch")?.trim() || "";
  const isSchoolMode = batchAccessCode.length > 0;
  const isPacketMode =
    isSchoolMode && searchParams.get("packet") === "1";

  const [scale, setScale] = useState<ScaleDetailDto | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [itemResponseStates, setItemResponseStates] = useState<
    Record<string, ItemResponseStatus>
  >({});
  const [missingIndices, setMissingIndices] = useState<number[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // 施测包/批次模式字段（由受测者填写脱敏编号并确认授权）
  const [studentNo, setStudentNo] = useState("");
  const [consentShareToTeacher, setConsentShareToTeacher] = useState(false);
  const [participantAge, setParticipantAge] = useState<"UNKNOWN"|"14_OR_OVER"|"UNDER_14">("UNKNOWN");
  const [guardianConfirmed, setGuardianConfirmed] = useState(false);
  const submissionEventUid = useRef<string | null>(null);
  const [schoolSetupDone, setSchoolSetupDone] = useState(!isSchoolMode);

  // 自动计时器与防重入跳题定时器
  const startedAtRef = useRef<number>(Date.now());
  const autoAdvanceTimerRef = useRef<number | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);

  const clearAutoAdvanceTimer = useCallback(() => {
    if (autoAdvanceTimerRef.current !== null) {
      window.clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => clearAutoAdvanceTimer();
  }, [clearAutoAdvanceTimer]);

  useEffect(() => {
    if (!isSchoolMode) {
      setSchoolSetupDone(true);
      return;
    }
    if (isPacketMode) {
      const packetSession = loadPacketSession(batchAccessCode);
      if (packetSession?.confirmed && packetSession.studentNo.trim().length >= 2) {
        setStudentNo(packetSession.studentNo.trim());
        setConsentShareToTeacher(packetSession.consentShareToTeacher);
        setSchoolSetupDone(true);
        return;
      }
    }
    setSchoolSetupDone(false);
  }, [isSchoolMode, isPacketMode, batchAccessCode]);

  useEffect(() => {
    if (!rawCode) return;
    let active = true;
    clearAutoAdvanceTimer();
    setLoadError(null);
    setScale(null);
    setCurrentIndex(0);
    setAnswers({});
    setItemResponseStates({});
    setMissingIndices([]);

    fetch(`/api/scales/${encodeURIComponent(rawCode)}`)
      .then(async (res) => {
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.message || "未找到该量表");
        }
        return res.json() as Promise<ScaleDetailDto>;
      })
      .then((data) => {
        if (!active) return;
        setScale(data);
        startedAtRef.current = Date.now();
        setElapsedSec(0);
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(err instanceof Error ? err.message : "加载量表失败");
      });

    return () => {
      active = false;
    };
  }, [rawCode, clearAutoAdvanceTimer]);

  useEffect(() => {
    if (!scale || !schoolSetupDone) return;
    startedAtRef.current = Date.now();
    const timer = window.setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - startedAtRef.current) / 1000));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [scale, schoolSetupDone]);

  if (loadError) {
    return (
      <>
        <DisclaimerBanner />
        <main className="mx-auto max-w-2xl px-4 py-16 text-center">
          <div className="rounded-md border border-line bg-surface p-8">
            <h1 className="text-title font-semibold text-ink">暂时打不开这套量表</h1>
            <p className="mt-2 text-muted">{loadError}</p>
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

  if (!scale) {
    return (
      <>
        <DisclaimerBanner />
        <main className="mx-auto max-w-2xl px-4 py-12 text-center text-muted">
          正在加载量表题目...
        </main>
      </>
    );
  }

  const currentItem = scale.items[currentIndex]!;
  const answeredCount = Object.keys(answers).length;
  const isLastQuestion = currentIndex === scale.itemCount - 1;
  const currentValue = answers[String(currentItem.index)] ?? null;

  function goToQuestion(targetIndex: number) {
    clearAutoAdvanceTimer();
    setCurrentIndex(
      Math.max(0, Math.min(scale!.itemCount - 1, targetIndex))
    );
  }

  function handleAnswer(val: number) {
    clearAutoAdvanceTimer();
    const key = String(currentItem.index);
    const nextAnswers = { ...answers, [key]: val };
    const nextStates: Record<string, ItemResponseStatus> = {
      ...itemResponseStates,
      [key]: "ANSWERED",
    };
    setAnswers(nextAnswers);
    setItemResponseStates(nextStates);
    setSubmitError(null);
    setMissingIndices((prev) => prev.filter((n) => n !== currentItem.index));

    // ASQ 流程：前 4 题全部明确答否时，第 5 题标记为跳过并停在末题提交
    if (
      scale!.code === "ASQ" &&
      currentItem.index === 4 &&
      [1, 2, 3, 4].every((idx) => nextAnswers[String(idx)] === 0)
    ) {
      setItemResponseStates({ ...nextStates, "5": "SKIPPED" });
    }

    if (!isLastQuestion) {
      const targetIndex = computeAutoAdvanceTarget(
        currentIndex,
        scale!.itemCount
      );
      autoAdvanceTimerRef.current = window.setTimeout(() => {
        autoAdvanceTimerRef.current = null;
        setCurrentIndex(targetIndex);
      }, 160);
    }
  }

  function handleAsqRefuseCurrent() {
    if (!scale || scale.code !== "ASQ") return;
    clearAutoAdvanceTimer();
    const key = String(currentItem.index);
    const nextAnswers = { ...answers };
    delete nextAnswers[key];
    const nextStates: Record<string, ItemResponseStatus> = {
      ...itemResponseStates,
      [key]: "REFUSED",
    };
    setAnswers(nextAnswers);
    setItemResponseStates(nextStates);
    if (!isLastQuestion) {
      goToQuestion(currentIndex + 1);
    }
  }

  async function handleSubmit() {
    if (!scale || submitting) return;
    clearAutoAdvanceTimer();

    if (isSchoolMode && studentNo.trim().length < 2) {
      setSubmitError("请先填写至少 2 位的脱敏个案编号或学号。");
      return;
    }

    // 提交前完整性校验（ASQ 前 4 题全否允许第 5 题正常跳过）
    const itemStatesMeta: ScaleItemStatesMetadata = {
      items: itemResponseStates,
      priorPositiveDetected: false,
    };
    const missing = getMissingQuestionIndices(scale.itemCount, answers, {
      scaleCode: scale.code,
      itemStates: itemStatesMeta,
    });
    if (missing.length > 0) {
      setMissingIndices(missing);
      setSubmitError(
        `还有 ${missing.length} 道题尚未作答，请点击下方未答题号补全后再提交。`
      );
      return;
    }

    setMissingIndices([]);
    setSubmitting(true);
    setSubmitError(null);

    try {
      const anonymousToken = getOrCreateAnonymousToken();
      const durationSec = Math.max(
        1,
        Math.round((Date.now() - startedAtRef.current) / 1000)
      );

      const uid =
        submissionEventUid.current ?? createAssessmentEventUid(scale.code);
      submissionEventUid.current = uid;
      const response = await fetch("/api/assessments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          anonymousToken,
          scaleCode: scale.code,
          answers,
          itemStates: itemStatesMeta,
          durationSec,
          mode: isSchoolMode ? "SCHOOL" : "PERSONAL",
          ...(isSchoolMode
            ? { batchAccessCode, studentNo: studentNo.trim() }
            : {}),
          consentShareToTeacher: isSchoolMode ? consentShareToTeacher : false,
          isMinorUnder14: participantAge === "UNDER_14",
          guardianConsentConfirmed:
            participantAge === "UNDER_14" && guardianConfirmed,
          eventUid: uid,
        }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        assessmentId?: string;
        message?: string;
      };

      if (!response.ok || !data.assessmentId) {
        setSubmitError(data.message || "提交测评失败，请稍后重试。");
        return;
      }

      if (isPacketMode) {
        markPacketScaleCompleted(batchAccessCode, scale.code, data.assessmentId);
        router.push(
          `/assess/packet/${encodeURIComponent(batchAccessCode)}?justCompleted=${encodeURIComponent(scale.code)}`
        );
        return;
      }

      router.push(`/report/${encodeURIComponent(data.assessmentId)}`);
    } catch {
      setSubmitError("网络连接异常或请求超时，请检查网络后重试。");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <DisclaimerBanner />
      <main className="mx-auto max-w-2xl px-4 py-8 sm:py-12 text-ink tabular-nums">
        {/* 顶栏精简：去掉标题上的小标签，只保留量表名、回顾时间与计时 */}
        <header className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-line pb-5">
          <div className="min-w-0">
            <h1 className="text-title font-semibold tracking-tight">{scale.name}</h1>
            <p className="mt-1.5 text-meta text-muted">
              {scale.timeframePrompt}
              {isSchoolMode && (
                <span className="ml-2 text-primary">
                  · {isPacketMode ? `咨询前测包 ${batchAccessCode}` : `施测批次 ${batchAccessCode}`}
                </span>
              )}
            </p>
          </div>
          <div className="flex items-center gap-3 text-xs text-muted">
            {isPacketMode && (
              <button
                type="button"
                onClick={() =>
                  router.push(
                    `/assess/packet/${encodeURIComponent(batchAccessCode)}`
                  )
                }
                className="font-medium text-primary underline underline-offset-2"
              >
                返回前测清单
              </button>
            )}
            {schoolSetupDone && <span>已用 {elapsedSec} 秒</span>}
          </div>
        </header>

        {isSchoolMode && !schoolSetupDone ? (
          <section className="rounded-md border border-line bg-surface p-6 sm:p-8">
            <h2 className="flex items-center gap-2 text-prompt font-semibold text-ink">
              <School aria-hidden size={19} className="text-primary" />
              填写脱敏编号并确认授权
            </h2>
            <p className="mt-1.5 text-meta text-muted">
              施测口令 {batchAccessCode}。请填写脱敏编号并确认是否授权咨询师归入个案档案，不勾选亦可完成作答。
            </p>

            <div className="mt-6">
              <label htmlFor="studentNo" className="block text-meta font-medium">
                脱敏个案编号 / 学号 <span className="text-urgent">*</span>
              </label>
              <input
                id="studentNo"
                type="text"
                value={studentNo}
                onChange={(e) => {
                  setStudentNo(e.target.value);
                  setSubmitError(null);
                }}
                placeholder="输入咨询师分配的脱敏编号，请勿填实名"
                className="mt-2 min-h-11 w-full rounded-md border border-control bg-surface px-3.5 text-body"
              />
            </div>

            <div className="mt-6 border-t border-line pt-5">
              <p className="text-meta font-medium text-ink">报告共享（可选）</p>
              <div
                role="group"
                aria-label="年龄范围"
                className="mt-2.5 grid grid-cols-3 gap-2"
              >
                {(
                  [
                    ["UNKNOWN", "暂不共享"],
                    ["14_OR_OVER", "已满 14 周岁"],
                    ["UNDER_14", "未满 14 周岁"],
                  ] as const
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    aria-pressed={participantAge === val}
                    onClick={() => {
                      setParticipantAge(val);
                      setGuardianConfirmed(false);
                      setConsentShareToTeacher(false);
                    }}
                    className={`min-h-11 rounded-md border px-3 py-2 text-xs font-medium transition-colors ${
                      participantAge === val
                        ? "border-primary bg-primary text-white"
                        : "border-line bg-surface text-ink hover:border-control"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {participantAge === "UNDER_14" && (
                <label className="mt-3 flex cursor-pointer items-center gap-2.5 text-meta text-ink">
                  <input
                    type="checkbox"
                    checked={guardianConfirmed}
                    onChange={(e) => {
                      setGuardianConfirmed(e.target.checked);
                      if (!e.target.checked) setConsentShareToTeacher(false);
                    }}
                    className="size-4 accent-primary"
                  />
                  监护人已阅读告知并确认
                </label>
              )}

              <label className="mt-3 flex cursor-pointer items-start gap-2.5 rounded-md bg-canvas p-3.5">
                <input
                  type="checkbox"
                  checked={consentShareToTeacher}
                  disabled={
                    participantAge === "UNKNOWN" ||
                    (participantAge === "UNDER_14" && !guardianConfirmed)
                  }
                  onChange={(e) => {
                    setConsentShareToTeacher(e.target.checked);
                    setSubmitError(null);
                  }}
                  className="mt-0.5 size-4 shrink-0 accent-primary"
                />
                <span className="text-meta text-ink">
                  同意将本次结果授权给负责心理咨询师归入个案档案
                </span>
              </label>
            </div>

            {submitError && (
              <p role="alert" className="mt-4 text-meta font-medium text-urgent">
                {submitError}
              </p>
            )}

            <button
              type="button"
              onClick={() => {
                if (studentNo.trim().length < 2) {
                  setSubmitError("请先填写至少 2 位的脱敏学号。");
                  return;
                }
                setSubmitError(null);
                setSchoolSetupDone(true);
              }}
              className="mt-6 flex min-h-12 w-full items-center justify-center gap-2 rounded-md bg-primary px-5 font-medium text-white"
            >
              开始作答 <ArrowRight aria-hidden size={17} />
            </button>
          </section>
        ) : (
          <>
            <QuestionCard
              current={currentIndex + 1}
              total={scale.itemCount}
              prompt={currentItem.prompt}
              options={currentItem.options.map((opt) => ({
                id: opt.value,
                label: opt.label,
              }))}
              value={currentValue}
              onAnswerAction={handleAnswer}
              disabled={submitting}
            />

            {scale.code === "ASQ" && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3 text-xs text-muted">
                <span>如暂不愿作答本题可选择拒答，系统将单独标记供咨询师会谈核实。</span>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleAsqRefuseCurrent}
                  className="rounded-md border border-control bg-surface px-3 py-1.5 font-medium text-ink hover:border-moderate hover:text-moderate"
                >
                  本题暂不回答
                </button>
              </div>
            )}

            {missingIndices.length > 0 && (
              <aside
                role="alert"
                className="mt-5 border-l-3 border-moderate bg-moderate-bg p-4 text-meta text-moderate space-y-3"
              >
                <div className="flex items-center gap-2 font-semibold">
                  <AlertCircle aria-hidden size={17} />
                  还有 {missingIndices.length} 道题未答，点题号直达：
                </div>
                <div className="flex flex-wrap gap-2">
                  {missingIndices.map((qNum) => (
                    <button
                      key={qNum}
                      type="button"
                      onClick={() => goToQuestion(qNum - 1)}
                      className="min-h-9 rounded-md border border-moderate bg-surface px-3 text-xs font-medium text-moderate hover:bg-tint hover:text-primary"
                    >
                      第 {qNum} 题
                    </button>
                  ))}
                </div>
              </aside>
            )}

            {submitError && missingIndices.length === 0 && (
              <p
                role="alert"
                className="mt-5 border-l-3 border-urgent bg-urgent-bg px-4 py-3 text-meta font-medium text-urgent"
              >
                {submitError}
              </p>
            )}

            <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                disabled={currentIndex === 0 || submitting}
                onClick={() => goToQuestion(currentIndex - 1)}
                className="inline-flex min-h-11 items-center gap-2 rounded-md border border-control bg-surface px-4 text-meta font-medium disabled:opacity-40"
              >
                <ArrowLeft aria-hidden size={16} />
                上一题
              </button>

              <span className="text-xs text-muted">
                已答 {answeredCount} / {scale.itemCount}
              </span>

              {!isLastQuestion ? (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => goToQuestion(currentIndex + 1)}
                  className="inline-flex min-h-11 items-center gap-2 rounded-md border border-primary bg-tint px-4 text-meta font-medium text-primary"
                >
                  下一题
                  <ArrowRight aria-hidden size={16} />
                </button>
              ) : (
                <button
                  type="button"
                  disabled={submitting || answeredCount === 0}
                  onClick={handleSubmit}
                  className="inline-flex min-h-11 items-center gap-2 rounded-md bg-primary px-6 text-meta font-medium text-white disabled:opacity-50"
                >
                  <CheckCircle2 aria-hidden size={17} />
                  {submitting ? "正在生成评估报告..." : "提交答卷并查看报告"}
                </button>
              )}
            </div>
          </>
        )}
      </main>
    </>
  );
}

export default function AssessPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto max-w-2xl px-4 py-12 text-center text-muted">
          正在准备测评环境...
        </main>
      }
    >
      <AssessWorkspace />
    </Suspense>
  );
}
