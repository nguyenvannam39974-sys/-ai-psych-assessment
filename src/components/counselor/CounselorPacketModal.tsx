"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import QRCode from "qrcode";
import {
  CheckCircle2,
  Copy,
  ExternalLink,
  EyeOff,
  QrCode,
  Send,
  Sparkles,
  X,
} from "lucide-react";
import { SCALE_LIST, type ScaleCategory, type ScaleCode } from "@/engine";
import {
  COUNSELOR_PACKET_PRESETS,
  SESSION_TAG_SUGGESTIONS,
} from "@/lib/counselor-cases";

const CATEGORY_LABELS: Readonly<Record<ScaleCategory, string>> = {
  DEPRESSION_ANXIETY: "情绪抑郁与焦虑",
  COMPREHENSIVE_CLINICAL: "综合临床与专项筛查",
  SLEEP_TRAUMA: "睡眠与创伤应激",
  DISTRESS_SOMATIC: "心理困扰与躯体症状",
  BURNOUT_ATTENTION: "倦怠、专注与拖延",
  SOCIAL_ATTACHMENT: "社交、孤独与亲密依恋",
  WELLBEING_SUPPORT: "自尊、幸福感与社会支持",
  PERSONALITY_RESILIENCE: "人格特质、情绪调节与韧性",
  SUBSTANCE: "行为成瘾与风险筛查",
};

const CATEGORY_ORDER: readonly ScaleCategory[] = [
  "DEPRESSION_ANXIETY",
  "COMPREHENSIVE_CLINICAL",
  "SLEEP_TRAUMA",
  "DISTRESS_SOMATIC",
  "BURNOUT_ATTENTION",
  "SOCIAL_ATTACHMENT",
  "WELLBEING_SUPPORT",
  "PERSONALITY_RESILIENCE",
  "SUBSTANCE",
];

export interface CounselorQrModalProps {
  title: string;
  caseCode: string;
  sessionTag?: string | null;
  url: string;
  onClose: () => void;
}

export function CounselorQrModal({
  title,
  caseCode,
  sessionTag,
  url,
  onClose,
}: CounselorQrModalProps) {
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [qrError, setQrError] = useState(false);

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(url, {
      width: 240,
      margin: 2,
      color: { dark: "#173938", light: "#ffffff" },
    })
      .then((dataUrl) => {
        if (active) setQrDataUrl(dataUrl);
      })
      .catch(() => {
        if (active) setQrError(true);
      });
    return () => {
      active = false;
    };
  }, [url]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="来访者施测包离线二维码"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-md border border-line bg-surface p-6 text-center"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2 text-left">
          <div>
            <h3 className="text-prompt font-semibold text-ink">
              专属施测离线二维码
            </h3>
            <p className="mt-0.5 text-meta text-muted">
              {caseCode}
              {sessionTag ? ` · ${sessionTag}` : ""}
            </p>
            <p className="text-xs text-muted">{title}</p>
          </div>
          <button
            type="button"
            aria-label="关闭二维码弹窗"
            onClick={onClose}
            className="rounded-lg p-1.5 text-muted hover:bg-canvas hover:text-ink"
          >
            <X size={18} aria-hidden />
          </button>
        </div>

        <div className="my-5 flex items-center justify-center rounded-md border border-line bg-canvas p-4">
          {qrError ? (
            <p className="text-meta text-urgent">
              二维码生成失败，请改用复制专属链接发送。
            </p>
          ) : qrDataUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={qrDataUrl}
              alt="来访者专属施测二维码"
              width={240}
              height={240}
              className="rounded-lg"
            />
          ) : (
            <p className="py-12 text-meta text-muted">正在本地生成二维码…</p>
          )}
        </div>

        <p className="break-all rounded-lg bg-canvas px-3 py-2 text-xs text-muted">
          {url}
        </p>
        <p className="mt-3 text-xs leading-5 text-muted">
          二维码完全在本地浏览器离线生成。如使用咨询室公用设备现场施测，请务必在<strong>无痕窗口</strong>打开，保护其他来访者隐私。
        </p>
      </div>
    </div>
  );
}

export interface PacketTargetCaseOption {
  id: string;
  caseCode: string;
  alias: string | null;
}

export interface CreatedPacketInfo {
  id: string;
  title: string;
  accessCode: string;
  clientCaseId: string;
  caseCode: string;
  sessionTag: string | null;
  scaleCodes: ScaleCode[];
  packetLink: string;
  createdAt: string;
}

export interface CounselorPacketModalProps {
  open: boolean;
  cases: readonly PacketTargetCaseOption[];
  lockedCaseId?: string;
  defaultCaseId?: string;
  onClose: () => void;
  onCreated?: (packet: CreatedPacketInfo) => void;
}

export function CounselorPacketModal({
  open,
  cases,
  lockedCaseId,
  defaultCaseId,
  onClose,
  onCreated,
}: CounselorPacketModalProps) {
  const [targetCaseId, setTargetCaseId] = useState(
    lockedCaseId || defaultCaseId || cases[0]?.id || ""
  );
  const [sessionTag, setSessionTag] = useState("T0 初诊前测");
  const [selectedScales, setSelectedScales] = useState<ScaleCode[]>([
    "PHQ-9",
    "GAD-7",
    "AIS",
    "ASQ",
  ]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [createdPacket, setCreatedPacket] = useState<CreatedPacketInfo | null>(
    null
  );
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [copyFeedback, setCopyFeedback] = useState("");

  useEffect(() => {
    if (!open) return;
    setTargetCaseId(lockedCaseId || defaultCaseId || cases[0]?.id || "");
    setError("");
    setCopyFeedback("");
    setCreatedPacket(null);
    setQrDataUrl("");
  }, [open, lockedCaseId, defaultCaseId, cases]);

  const createdFullUrl = useMemo(() => {
    if (!createdPacket) return "";
    if (typeof window === "undefined") return createdPacket.packetLink;
    return `${window.location.origin}${createdPacket.packetLink}`;
  }, [createdPacket]);

  useEffect(() => {
    if (!createdFullUrl) return;
    let active = true;
    QRCode.toDataURL(createdFullUrl, {
      width: 200,
      margin: 2,
      color: { dark: "#173938", light: "#ffffff" },
    })
      .then((dataUrl) => {
        if (active) setQrDataUrl(dataUrl);
      })
      .catch(() => {
        if (active) setQrDataUrl("");
      });
    return () => {
      active = false;
    };
  }, [createdFullUrl]);

  const groupedScales = useMemo(() => {
    return CATEGORY_ORDER.map((cat) => ({
      category: cat,
      label: CATEGORY_LABELS[cat],
      items: SCALE_LIST.filter((s) => s.category === cat),
    })).filter((g) => g.items.length > 0);
  }, []);

  const totalEstimatedMin = useMemo(() => {
    return selectedScales.reduce((acc, code) => {
      const s = SCALE_LIST.find((x) => x.code === code);
      if (!s) return acc;
      return acc + Math.max(1, Math.ceil(Math.max(60, s.itemCount * 10) / 60));
    }, 0);
  }, [selectedScales]);

  if (!open) return null;

  function toggleScale(code: ScaleCode) {
    setError("");
    setSelectedScales((prev) => {
      if (prev.includes(code)) return prev.filter((c) => c !== code);
      if (prev.length >= 5) {
        setError("单个施测包最多勾选 5 套量表，避免加重来访者作答负担。");
        return prev;
      }
      return [...prev, code];
    });
  }

  function applyPreset(presetId: string) {
    const preset = COUNSELOR_PACKET_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setSelectedScales([...preset.scales]);
    if (!sessionTag.trim() || SESSION_TAG_SUGGESTIONS.includes(sessionTag)) {
      setSessionTag(preset.defaultSessionTag);
    }
    setError("");
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    if (!targetCaseId) {
      setError("请先选择一个活跃来访者档案。");
      return;
    }
    if (selectedScales.length < 1 || selectedScales.length > 5) {
      setError("请从内置 27 套量表中勾选 1 至 5 套量表。");
      return;
    }

    setBusy(true);
    setError("");
    try {
      const res = await fetch(
        `/api/counselor/cases/${encodeURIComponent(targetCaseId)}/packets`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            scaleCodes: selectedScales,
            sessionTag: sessionTag.trim() || "阶段测评",
          }),
        }
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.message || "生成施测包失败，请重试。");
        return;
      }
      const pkt = json.packet as CreatedPacketInfo;
      setCreatedPacket(pkt);
      onCreated?.(pkt);
    } catch {
      setError("网络请求失败，请稍后重试。");
    } finally {
      setBusy(false);
    }
  }

  async function handleCopyLink() {
    if (!createdFullUrl) return;
    try {
      await navigator.clipboard.writeText(createdFullUrl);
      setCopyFeedback("已复制专属施测链接，可发送给来访者或在无痕窗口打开。");
    } catch {
      setCopyFeedback(`自动复制受限，请手动复制：${createdFullUrl}`);
    }
  }

  const lockedCase = lockedCaseId
    ? cases.find((c) => c.id === lockedCaseId)
    : null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="发起施测包"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={onClose}
    >
      <div
        className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-md border border-line bg-surface p-5 sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-prompt font-semibold text-ink">
              发起咨询施测包（1–5 套内置量表）
            </h2>
            <p className="mt-1 text-meta text-muted">
              支持 4 套临床常用一键预设或从全部 27 套量表中自由组合，来访者授权提交后自动归档至对应个案时间线。
            </p>
          </div>
          <button
            type="button"
            aria-label="关闭发起施测包弹窗"
            onClick={onClose}
            className="rounded-lg p-1.5 text-muted hover:bg-canvas hover:text-ink"
          >
            <X size={18} aria-hidden />
          </button>
        </div>

        {/* 现场施测无痕窗口隐私提示 */}
        <aside className="mt-4 flex items-start gap-2.5 rounded-md border border-primary/25 bg-tint p-3.5 text-xs leading-5 text-ink">
          <EyeOff aria-hidden size={17} className="mt-0.5 shrink-0 text-primary" />
          <span>
            <strong>现场施测隐私提示：</strong>
            使用咨询室设备现场给来访者填写时，请务必在浏览器<strong>无痕窗口</strong>中打开专属链接，避免暴露咨询师工作台与其他来访者档案。
          </span>
        </aside>

        {createdPacket ? (
          <div className="mt-5 space-y-4">
            <div className="rounded-md border border-primary/30 bg-tint/60 p-4 space-y-2">
              <p className="flex items-center gap-2 font-semibold text-primary">
                <CheckCircle2 aria-hidden size={18} />
                施测包已生成：{createdPacket.caseCode}
                {createdPacket.sessionTag ? ` · ${createdPacket.sessionTag}` : ""}
              </p>
              <p className="text-meta text-ink">
                包含量表：{createdPacket.scaleCodes.join(" → ")}（口令{" "}
                {createdPacket.accessCode}）
              </p>
              <p className="break-all rounded-lg bg-surface px-3 py-2 text-xs text-muted">
                {createdFullUrl}
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-[220px_1fr] items-center">
              <div className="flex flex-col items-center justify-center rounded-md border border-line bg-canvas p-4">
                {qrDataUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={qrDataUrl}
                    alt="施测包离线二维码"
                    width={200}
                    height={200}
                    className="rounded-lg"
                  />
                ) : (
                  <div className="flex flex-col items-center gap-2 py-10 text-xs text-muted">
                    <QrCode size={24} aria-hidden />
                    正在生成离线二维码…
                  </div>
                )}
                <span className="mt-2 text-xs text-muted">
                  本地离线生成 · 扫码即测
                </span>
              </div>

              <div className="space-y-3">
                <p className="text-meta leading-6 text-ink">
                  来访者打开链接后可按顺序连续作答，勾选授权共享后，系统将自动写入该个案的纵向评估记录，供会谈与复测对比使用。
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleCopyLink}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-primary px-4 text-meta font-medium text-white"
                  >
                    <Copy size={15} aria-hidden />
                    复制专属链接
                  </button>
                  <a
                    href={createdPacket.packetLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-control bg-surface px-4 text-meta font-medium text-ink hover:border-primary hover:text-primary"
                  >
                    <ExternalLink size={15} aria-hidden />
                    新标签打开前测页
                  </a>
                  <button
                    type="button"
                    onClick={onClose}
                    className="min-h-11 rounded-lg border border-line bg-canvas px-4 text-meta font-medium text-muted hover:text-ink"
                  >
                    完成并关闭
                  </button>
                </div>
                {copyFeedback && (
                  <p role="status" className="text-xs font-medium text-primary">
                    {copyFeedback}
                  </p>
                )}
              </div>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-5 space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-meta font-medium">
                目标来访者档案 <span className="text-urgent">*</span>
                {lockedCase ? (
                  <div className="mt-1.5 flex min-h-11 items-center rounded-lg border border-line bg-canvas px-3 text-meta font-semibold text-primary">
                    {lockedCase.caseCode}
                    {lockedCase.alias ? ` · ${lockedCase.alias}` : ""}
                  </div>
                ) : (
                  <select
                    value={targetCaseId}
                    onChange={(e) => {
                      setTargetCaseId(e.target.value);
                      setError("");
                    }}
                    className="mt-1.5 min-h-11 w-full rounded-lg border border-control bg-surface px-3 text-meta"
                  >
                    {cases.length === 0 ? (
                      <option value="">暂无活跃个案，请先新建档案</option>
                    ) : (
                      cases.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.caseCode}
                          {c.alias ? ` · ${c.alias}` : ""}
                        </option>
                      ))
                    )}
                  </select>
                )}
              </label>

              <label className="block text-meta font-medium">
                测量节点标签（如 T0 初诊前测）
                <input
                  type="text"
                  maxLength={40}
                  value={sessionTag}
                  onChange={(e) => {
                    setSessionTag(e.target.value);
                    setError("");
                  }}
                  placeholder="例如：T0 初诊前测 / T1 第3次会谈复测"
                  className="mt-1.5 min-h-11 w-full rounded-lg border border-control bg-surface px-3 text-meta"
                />
              </label>
            </div>

            {/* 快捷测量节点 */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-muted">常用节点：</span>
              {SESSION_TAG_SUGGESTIONS.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setSessionTag(tag)}
                  className={`rounded-md border px-2.5 py-1 text-xs transition ${
                    sessionTag === tag
                      ? "border-primary bg-tint font-medium text-primary"
                      : "border-line bg-canvas text-muted hover:border-primary/40 hover:text-ink"
                  }`}
                >
                  {tag}
                </button>
              ))}
            </div>

            {/* 4 套咨询师常用一键预设 */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-meta font-medium text-ink">
                  <Sparkles aria-hidden size={15} className="text-primary" />
                  咨询师常用一键预设
                </span>
                <span className="rounded-lg bg-tint px-2.5 py-1 text-xs font-semibold text-primary">
                  已选 {selectedScales.length} / 5 套 · 预计约 {totalEstimatedMin}{" "}
                  分钟
                </span>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                {COUNSELOR_PACKET_PRESETS.map((preset) => {
                  const isActive =
                    selectedScales.length === preset.scales.length &&
                    preset.scales.every((s) => selectedScales.includes(s));
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => applyPreset(preset.id)}
                      className={`rounded-md border p-3 text-left transition ${
                        isActive
                          ? "border-primary bg-tint"
                          : "border-line bg-canvas hover:border-primary/50"
                      }`}
                    >
                      <p className="text-meta font-semibold text-ink">
                        {preset.label}
                      </p>
                      <p className="mt-0.5 text-xs text-muted">
                        {preset.description}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 全部 27 套内置量表自由勾选 */}
            <div className="space-y-3">
              <p className="text-meta font-medium text-ink">
                自定义勾选量表（全部 27 套内置量表，任选 1–5 套）
              </p>
              <div className="max-h-64 space-y-3 overflow-y-auto rounded-md border border-line bg-canvas p-3">
                {groupedScales.map((group) => (
                  <fieldset key={group.category} className="space-y-1.5">
                    <legend className="text-xs font-semibold text-muted">
                      {group.label}
                    </legend>
                    <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
                      {group.items.map((scale) => {
                        const checked = selectedScales.includes(scale.code);
                        const disabled = !checked && selectedScales.length >= 5;
                        return (
                          <label
                            key={scale.code}
                            className={`flex min-h-10 cursor-pointer items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-xs transition ${
                              checked
                                ? "border-primary bg-tint text-primary"
                                : disabled
                                  ? "cursor-not-allowed border-line bg-surface/60 text-muted opacity-55"
                                  : "border-line bg-surface text-ink hover:border-primary/40"
                            }`}
                          >
                            <span className="flex min-w-0 items-center gap-1.5">
                              <input
                                type="checkbox"
                                checked={checked}
                                disabled={disabled}
                                onChange={() => toggleScale(scale.code)}
                                className="size-4 shrink-0 accent-primary"
                              />
                              <span className="truncate font-semibold">
                                {scale.code}
                              </span>
                              <span className="truncate text-muted">
                                {scale.shortName.replace(scale.code, "").trim()}
                              </span>
                            </span>
                            <span className="shrink-0 text-[11px] text-muted">
                              {scale.itemCount}题
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </fieldset>
                ))}
              </div>
            </div>

            {error && (
              <p role="alert" className="text-meta font-medium text-urgent">
                {error}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
              <span className="text-xs text-muted">
                {selectedScales.length > 0
                  ? `施测顺序：${selectedScales.join(" → ")}`
                  : "请至少选择 1 套量表"}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-11 rounded-lg border border-control bg-surface px-4 text-meta font-medium text-ink"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={busy || !targetCaseId || selectedScales.length === 0}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-primary px-5 text-meta font-medium text-white disabled:opacity-50"
                >
                  <Send size={15} aria-hidden />
                  {busy ? "正在生成…" : "生成专属链接与二维码"}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
