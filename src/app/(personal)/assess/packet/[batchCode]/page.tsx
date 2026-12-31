"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock3,
  FileText,
  PlayCircle,
  ShieldCheck,
} from "lucide-react";
import { DisclaimerBanner } from "@/components/clinical";
import { getOrCreateAnonymousToken } from "@/lib/anonymous-token";
import {
  loadPacketSession,
  savePacketSession,
} from "@/lib/packet-session";

interface PacketScaleMeta {
  code: string;
  name: string;
  shortName: string;
  description: string;
  itemCount: number;
  estimatedMinutes: number;
}

interface PacketBatchApiResponse {
  batch: {
    accessCode: string;
    title: string;
    schoolName: string;
    mode: "SCREENING" | "CASE_PRETEST" | string;
    isCounselorPacket?: boolean;
    caseRef: string | null;
    sessionTag?: string | null;
    status: string;
    scaleCount: number;
    totalEstimatedMinutes: number;
    scales: PacketScaleMeta[];
  };
  completedScales: Array<{
    scaleCode: string;
    assessmentId: string;
    submittedAt: string;
  }>;
}

function PacketWorkspace() {
  const params = useParams<{ batchCode: string }>();
  const searchParams = useSearchParams();
  const router = useRouter();

  const batchCode = params?.batchCode
    ? decodeURIComponent(params.batchCode).trim()
    : "";
  const justCompleted = searchParams.get("justCompleted")?.trim() || "";

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<PacketBatchApiResponse | null>(null);

  // 脱敏学生标识与自主共享选择（P0-5：默认不强制，由受测者自主勾选）
  const [studentNo, setStudentNo] = useState("");
  const [consentShareToTeacher, setConsentShareToTeacher] = useState(false);
  const [setupError, setSetupError] = useState<string | null>(null);
  const [sessionCompletedMap, setSessionCompletedMap] = useState<
    Record<string, { assessmentId: string; submittedAt: string }>
  >({});

  const loadPacket = useCallback(async () => {
    if (!batchCode) {
      setError("缺少前测包口令码。");
      setLoading(false);
      return;
    }

    const stored = loadPacketSession(batchCode);
    if (stored) {
      setStudentNo(stored.studentNo);
      setConsentShareToTeacher(stored.consentShareToTeacher);
      setSessionCompletedMap(stored.completedMap);
    }

    try {
      const token = getOrCreateAnonymousToken();
      const res = await fetch(
        `/api/batches/${encodeURIComponent(batchCode)}?anonymousToken=${encodeURIComponent(token)}`,
        { cache: "no-store" }
      );
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.message || "未找到对应的前测组合包");
      }
      const json = (await res.json()) as PacketBatchApiResponse;
      setData(json);
      if (!stored?.studentNo && json.batch.caseRef) {
        setStudentNo(json.batch.caseRef);
      }
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "加载前测组合包失败");
    } finally {
      setLoading(false);
    }
  }, [batchCode]);

  useEffect(() => {
    loadPacket();
  }, [loadPacket]);

  // 合并服务端已完成记录与本标签页会话已完成记录
  const completedByScale = useMemo(() => {
    const map: Record<string, { assessmentId: string; submittedAt: string }> = {
      ...sessionCompletedMap,
    };
    for (const item of data?.completedScales ?? []) {
      map[item.scaleCode] = {
        assessmentId: item.assessmentId,
        submittedAt: item.submittedAt,
      };
    }
    return map;
  }, [data, sessionCompletedMap]);

  if (loading) {
    return (
      <>
        <DisclaimerBanner />
        <main className="mx-auto max-w-3xl px-4 py-16 text-center text-muted">
          正在加载前测组合包信息...
        </main>
      </>
    );
  }

  if (error || !data) {
    return (
      <>
        <DisclaimerBanner />
        <main className="mx-auto max-w-2xl px-4 py-16 text-center">
          <div className="rounded-md border border-line bg-surface p-8">
            <h1 className="text-title font-semibold text-ink">
              暂时打不开前测组合包
            </h1>
            <p className="mt-2 text-muted">{error ?? "批次不存在或已失效"}</p>
            <Link
              href="/"
              className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-md bg-primary px-5 font-medium text-white"
            >
              <ArrowLeft aria-hidden size={16} />
              返回量表库
            </Link>
          </div>
        </main>
      </>
    );
  }

  const { batch } = data;
  const completedCount = batch.scales.filter(
    (s) => Boolean(completedByScale[s.code])
  ).length;
  const allCompleted =
    batch.scales.length > 0 && completedCount >= batch.scales.length;
  const nextScale =
    batch.scales.find((s) => !completedByScale[s.code]) ?? null;

  function launchScale(scaleCode: string) {
    const trimmed = studentNo.trim();
    if (trimmed.length < 2) {
      setSetupError("请先填写至少 2 位的脱敏编号或学号再开始作答。");
      return;
    }
    setSetupError(null);
    savePacketSession(batch.accessCode, {
      studentNo: trimmed,
      consentShareToTeacher,
      confirmed: true,
      completedMap: completedByScale,
    });
    router.push(
      `/assess/${encodeURIComponent(scaleCode)}?batch=${encodeURIComponent(batch.accessCode)}&packet=1`
    );
  }

  return (
    <>
      <DisclaimerBanner />
      <main className="mx-auto max-w-3xl px-4 py-10 text-ink tabular-nums">
        {/* 页头直接落画布，去掉标题上方四连胶囊标签 */}
        <header className="border-b border-line pb-7">
          <h1 className="text-title font-semibold tracking-tight">{batch.title}</h1>
          <p className="mt-2 text-meta text-muted">
            {batch.schoolName} · 口令 {batch.accessCode}
            {batch.caseRef ? ` · 编号 ${batch.caseRef}` : ""}
            {batch.sessionTag ? ` · ${batch.sessionTag}` : ""}
            {" · "}共 {batch.scaleCount} 套，约 {batch.totalEstimatedMinutes} 分钟
          </p>

          {/* 分段可视化进度标尺 */}
          <div className="mt-6">
            <div className="flex items-center justify-between text-xs text-muted">
              <span className="font-semibold text-ink">
                完成进度 {completedCount} / {batch.scaleCount}
              </span>
              <span>{allCompleted ? "已全部完成" : "按顺序逐套作答"}</span>
            </div>
            <div className="mt-2 flex gap-1.5">
              {batch.scales.map((s) => (
                <span
                  key={s.code}
                  className={`h-2 flex-1 rounded-[2px] ${
                    completedByScale[s.code] ? "bg-primary" : "bg-line"
                  }`}
                />
              ))}
            </div>
          </div>

          {justCompleted && !allCompleted && (
            <p
              role="status"
              className="mt-4 flex items-center gap-2 border-l-3 border-primary bg-tint px-4 py-2.5 text-meta font-medium text-primary"
            >
              <CheckCircle2 aria-hidden size={16} />
              已完成 {justCompleted}，可以继续下一套。
            </p>
          )}
        </header>

        {batch.status === "CLOSED" ? (
          <section className="mt-8 rounded-md border border-line bg-surface p-6 text-center">
            <p className="font-semibold text-ink">该前测组合包已关闭</p>
            <p className="mt-1 text-meta text-muted">
              如需继续测评，请联系你的心理咨询师获取新的施测链接。
            </p>
          </section>
        ) : (
          <>
            {/* 脱敏标识与自主共享选择 */}
            <section className="mt-8 rounded-md border border-line bg-surface p-6">
              <h2 className="flex items-center gap-2 text-prompt font-semibold">
                <ShieldCheck aria-hidden size={18} className="text-primary" />
                脱敏编号与共享选择
              </h2>
              <div className="mt-4">
                <label htmlFor="packetStudentNo" className="block text-meta font-medium">
                  脱敏个案号 / 学号 <span className="text-urgent">*</span>
                </label>
                <input
                  id="packetStudentNo"
                  type="text"
                  value={studentNo}
                  onChange={(e) => {
                    setStudentNo(e.target.value);
                    setSetupError(null);
                  }}
                  placeholder="填写脱敏编号或学号，请勿填实名"
                  className="mt-1.5 min-h-11 w-full rounded-md border border-control bg-surface px-3.5 text-body"
                />
              </div>

              <label className="mt-4 flex cursor-pointer items-start gap-3 rounded-md bg-canvas p-3.5">
                <input
                  type="checkbox"
                  checked={consentShareToTeacher}
                  onChange={(e) => {
                    setConsentShareToTeacher(e.target.checked);
                    setSetupError(null);
                  }}
                  className="mt-1 size-4 shrink-0 accent-primary"
                />
                <span className="text-meta leading-6 text-ink">
                  <strong>
                    同意将本次量表报告授权给责任心理咨询师归入个案记录
                  </strong>
                  （可选，随时可撤回；不勾选仍可完成全部作答并查看本次报告）
                </span>
              </label>

              {setupError && (
                <p role="alert" className="mt-3 text-meta font-medium text-urgent">
                  {setupError}
                </p>
              )}

              {!allCompleted && nextScale && (
                <button
                  type="button"
                  onClick={() => launchScale(nextScale.code)}
                  className="mt-5 flex min-h-12 w-full items-center justify-center gap-2 rounded-md bg-primary px-5 font-medium text-white hover:opacity-95"
                >
                  <PlayCircle aria-hidden size={17} />
                  {completedCount === 0
                    ? `开始第 1 套：${nextScale.shortName}`
                    : `继续下一套：${nextScale.shortName}`}
                  <ArrowRight aria-hidden size={17} />
                </button>
              )}
            </section>

            {/* 待测清单：单层容器 + 细线分隔，不再框套框 */}
            <section className="mt-10 rounded-md border border-line bg-surface px-6 py-5">
              <h2 className="text-prompt font-semibold">
                待测量表清单（{batch.scales.length} 套）
              </h2>
              <ol className="mt-3 divide-y divide-line">
                {batch.scales.map((scale, idx) => {
                  const done = completedByScale[scale.code];
                  const isNext = nextScale?.code === scale.code;
                  return (
                    <li
                      key={scale.code}
                      className="flex flex-wrap items-center justify-between gap-4 py-4"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs text-muted">
                            0{idx + 1} · {scale.code}
                          </span>
                          <strong className="text-body text-ink">
                            {scale.name}
                          </strong>
                          {done && (
                            <span className="rounded bg-tint px-1.5 py-0.5 text-xs font-medium text-primary">
                              已完成
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-meta text-muted">
                          {scale.itemCount} 题 · 约 {scale.estimatedMinutes} 分钟 ·{" "}
                          {scale.description}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        {done ? (
                          <Link
                            href={`/report/${encodeURIComponent(done.assessmentId)}`}
                            className="inline-flex min-h-10 items-center gap-1.5 rounded-md border border-primary bg-surface px-3.5 text-meta font-medium text-primary hover:bg-tint"
                          >
                            <FileText aria-hidden size={15} />
                            查看报告
                          </Link>
                        ) : (
                          <button
                            type="button"
                            onClick={() => launchScale(scale.code)}
                            className={`inline-flex min-h-10 items-center gap-1.5 rounded-md px-4 text-meta font-medium ${
                              isNext
                                ? "bg-primary text-white"
                                : "border border-control bg-surface text-ink hover:border-primary hover:text-primary"
                            }`}
                          >
                            <Clock3 aria-hidden size={15} />
                            {isNext ? "立即作答" : "开始"}
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ol>
            </section>

            {/* 全部完成汇总提示 */}
            {allCompleted && (
              <section className="mt-8 border-l-3 border-primary bg-tint p-6 space-y-3">
                <h2 className="flex items-center gap-2 text-prompt font-semibold text-primary">
                  <CheckCircle2 aria-hidden size={20} />
                  前测组合包已全部完成
                </h2>
                <p className="text-meta leading-6 text-ink">
                  全部 {batch.scales.length} 套量表均已提交并生成报告。若已勾选授权，结果将同步至咨询师工作台用于后续会谈参考。
                </p>
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <Link
                    href="/"
                    className="inline-flex min-h-10 items-center gap-2 rounded-md border border-control bg-surface px-4 text-meta font-medium text-ink"
                  >
                    返回量表库
                  </Link>
                </div>
              </section>
            )}

          </>
        )}
      </main>
    </>
  );
}

export default function AssessmentPacketPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto max-w-3xl px-4 py-16 text-center text-muted">
          正在准备前测组合包...
        </main>
      }
    >
      <PacketWorkspace />
    </Suspense>
  );
}
