"use client";

import React, { useEffect, useState, type FormEvent } from "react";
import {
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  PlugZap,
  ShieldCheck,
  Trash2,
  X,
  AlertCircle,
} from "lucide-react";
import type { AiConfigMode, PublicAiSettings } from "@/lib/ai/runtime-config";

interface ProviderPreset {
  id: string;
  label: string;
  baseUrl: string;
  model: string;
  disableThinking?: boolean;
}

const PROVIDER_PRESETS: readonly ProviderPreset[] = [
  {
    id: "deepseek",
    label: "DeepSeek",
    baseUrl: "https://api.deepseek.com",
    model: "deepseek-chat",
    disableThinking: false,
  },
  {
    id: "dashscope",
    label: "通义千问",
    baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    model: "qwen-plus",
    disableThinking: false,
  },
  {
    id: "zhipu",
    label: "智谱 GLM",
    baseUrl: "https://open.bigmodel.cn/api/paas/v4",
    model: "glm-4-flash",
    disableThinking: false,
  },
  {
    id: "siliconflow",
    label: "硅基流动",
    baseUrl: "https://api.siliconflow.cn/v1",
    model: "Qwen/Qwen2.5-72B-Instruct",
    disableThinking: false,
  },
  {
    id: "openai",
    label: "OpenAI",
    baseUrl: "https://api.openai.com/v1",
    model: "gpt-4o-mini",
    disableThinking: false,
  },
  {
    id: "ollama",
    label: "本地 Ollama",
    baseUrl: "http://127.0.0.1:11434/v1",
    model: "qwen2.5:14b",
    disableThinking: false,
  },
];

export interface AiSettingsModalProps {
  open: boolean;
  onClose: () => void;
  onSaved: (settings: PublicAiSettings) => void;
}

export function AiSettingsModal({
  open,
  onClose,
  onSaved,
}: AiSettingsModalProps) {
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);

  const [snapshot, setSnapshot] = useState<PublicAiSettings | null>(null);
  const [mode, setMode] = useState<AiConfigMode>("ENV_DEFAULT");
  const [providerLabel, setProviderLabel] = useState("自定义 OpenAI 兼容接口");
  const [baseUrl, setBaseUrl] = useState("");
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [clearApiKey, setClearApiKey] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const [model, setModel] = useState("");
  const [timeoutSec, setTimeoutSec] = useState(35);
  const [disableThinking, setDisableThinking] = useState(false);

  const [errorMessage, setErrorMessage] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    setErrorMessage("");
    setStatusMessage("");
    setTestResult(null);
    setApiKeyInput("");
    setClearApiKey(false);
    setShowKey(false);

    fetch("/api/settings/ai", { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw new Error("failed");
        return (await res.json()) as PublicAiSettings;
      })
      .then((data) => {
        if (!active) return;
        setSnapshot(data);
        setMode(data.mode);
        setProviderLabel(data.custom.providerLabel || "自定义 OpenAI 兼容接口");
        setBaseUrl(data.custom.baseUrl || "");
        setModel(data.custom.model || "");
        setTimeoutSec(Math.round((data.custom.timeoutMs || 35000) / 1000));
        setDisableThinking(data.custom.disableThinking);
      })
      .catch(() => {
        if (active) setErrorMessage("暂时无法读取当前模型设置，请稍后重试。");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const hasSavedCustomKey = Boolean(snapshot?.custom.hasApiKey) && !clearApiKey;

  function applyPreset(preset: ProviderPreset) {
    setMode("CUSTOM_API");
    setProviderLabel(preset.label);
    setBaseUrl(preset.baseUrl);
    setModel(preset.model);
    if (typeof preset.disableThinking === "boolean") {
      setDisableThinking(preset.disableThinking);
    }
    setErrorMessage("");
    setTestResult(null);
  }

  async function handleTestConnection() {
    if (testing) return;
    setTesting(true);
    setTestResult(null);
    setErrorMessage("");
    try {
      const payload =
        mode === "ENV_DEFAULT"
          ? { useEnv: true }
          : {
              useEnv: false,
              baseUrl: baseUrl.trim(),
              apiKey: apiKeyInput.trim() || undefined,
              model: model.trim(),
              disableThinking,
            };

      const res = await fetch("/api/settings/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        message?: string;
      };
      setTestResult({
        ok: Boolean(json.ok),
        message: json.message || "连通性测试未返回有效结果。",
      });
    } catch {
      setTestResult({
        ok: false,
        message: "测试请求发送失败，请确认本地服务正常运行。",
      });
    } finally {
      setTesting(false);
    }
  }

  async function handleSave(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setErrorMessage("");
    setStatusMessage("");

    try {
      const res = await fetch("/api/settings/ai", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode,
          providerLabel: providerLabel.trim() || "自定义 OpenAI 兼容接口",
          baseUrl: baseUrl.trim(),
          ...(apiKeyInput.trim() ? { apiKey: apiKeyInput.trim() } : {}),
          ...(clearApiKey ? { clearApiKey: true } : {}),
          model: model.trim(),
          timeoutMs: Math.min(120, Math.max(25, Math.round(timeoutSec))) * 1000,
          disableThinking,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMessage(
          (json as { message?: string }).message || "保存模型设置失败，请检查表单。"
        );
        return;
      }
      const next = json as PublicAiSettings;
      setSnapshot(next);
      setApiKeyInput("");
      setClearApiKey(false);
      setStatusMessage("外部模型配置已保存并立即生效，后续量表分析将按新配置执行。");
      onSaved(next);
    } catch {
      setErrorMessage("网络异常，暂时无法保存设置。");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-ink/40 p-4 sm:items-center"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="ai-settings-dialog-title"
        className="my-6 w-full max-w-2xl rounded-md border border-line bg-surface text-ink"
      >
        <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4 sm:px-6">
          <div>
            <h2
              id="ai-settings-dialog-title"
              className="text-prompt font-semibold text-ink"
            >
              外部模型 API 设置
            </h2>
            <p className="mt-0.5 text-xs text-muted">
              配置独立 OpenAI 兼容接口参与量表深度分析，保存后即时生效，无需重启服务。
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭模型设置"
            className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-line bg-canvas text-muted hover:border-primary hover:text-primary"
          >
            <X aria-hidden size={16} />
          </button>
        </div>

        <form onSubmit={handleSave} className="space-y-5 px-5 py-5 sm:px-6">
          {loading ? (
            <p className="py-8 text-center text-meta text-muted">
              正在读取当前外部模型配置…
            </p>
          ) : (
            <>
              {/* 当前实际生效状态条 */}
              {snapshot && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-line bg-canvas px-4 py-3 text-xs">
                  <div className="flex items-center gap-2">
                    <span
                      aria-hidden="true"
                      className={`h-2.5 w-2.5 rounded-full ${
                        snapshot.effectiveActive ? "bg-primary" : "bg-control"
                      }`}
                    />
                    <span className="font-semibold text-ink">
                      当前生效：
                      {snapshot.effectiveSource === "CUSTOM_API"
                        ? `独立外部模型（${snapshot.effectiveProviderLabel} · ${snapshot.effectiveModel}）`
                        : snapshot.effectiveSource === "ENV_DEFAULT"
                          ? `环境变量默认模型（${snapshot.effectiveModel}）`
                          : "仅本地确定性深度模板"}
                    </span>
                  </div>
                  {snapshot.custom.updatedAt && (
                    <span className="text-muted">
                      上次更新：{snapshot.custom.updatedAt.replace("T", " ").slice(0, 16)}
                    </span>
                  )}
                </div>
              )}

              {/* 三态运行模式切换 */}
              <fieldset className="space-y-2">
                <legend className="text-xs font-semibold text-ink">
                  量表结果分析引擎模式
                </legend>
                <div className="grid gap-2 sm:grid-cols-3">
                  {(
                    [
                      {
                        value: "CUSTOM_API",
                        title: "独立外部 API",
                        desc: "优先调用下方自定义模型接口",
                      },
                      {
                        value: "ENV_DEFAULT",
                        title: "系统默认 (.env)",
                        desc: snapshot?.env.configured
                          ? `已检测：${snapshot.env.model}`
                          : "当前 .env 未配置密钥",
                      },
                      {
                        value: "DISABLED",
                        title: "仅本地模板",
                        desc: "完全离线，不发起外部调用",
                      },
                    ] as const
                  ).map((opt) => {
                    const active = mode === opt.value;
                    return (
                      <label
                        key={opt.value}
                        className={`flex cursor-pointer flex-col rounded-md border px-3 py-2.5 transition ${
                          active
                            ? "border-primary bg-tint/70 text-ink"
                            : "border-line bg-surface text-muted hover:border-control"
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <input
                            type="radio"
                            name="ai-mode"
                            value={opt.value}
                            checked={active}
                            onChange={() => {
                              setMode(opt.value);
                              setErrorMessage("");
                              setTestResult(null);
                            }}
                            className="accent-primary"
                          />
                          <span className="text-xs font-semibold text-ink">
                            {opt.title}
                          </span>
                        </div>
                        <span className="mt-1 pl-5 text-[11px] leading-4 text-muted">
                          {opt.desc}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>

              {/* 独立 API 配置表单区 */}
              {mode === "CUSTOM_API" && (
                <div className="space-y-4 rounded-md border border-line bg-canvas p-4">
                  {/* 常用服务商快捷预设 */}
                  <div>
                    <p className="mb-2 text-xs font-medium text-muted">
                      快捷填充常用 OpenAI 兼容服务商（点击后只需补充 API Key）：
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {PROVIDER_PRESETS.map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => applyPreset(preset)}
                          className="rounded border border-line bg-surface px-2.5 py-1 text-xs font-medium text-ink transition hover:border-primary hover:bg-tint hover:text-primary"
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="block text-xs font-medium text-ink">
                      服务商备注名称
                      <input
                        type="text"
                        maxLength={60}
                        value={providerLabel}
                        onChange={(e) => setProviderLabel(e.target.value)}
                        placeholder="如 DeepSeek / 自建网关"
                        className="mt-1 min-h-10 w-full rounded-md border border-control bg-surface px-3 text-meta text-ink"
                      />
                    </label>
                    <label className="block text-xs font-medium text-ink">
                      模型名称（Model）<span className="text-urgent">*</span>
                      <input
                        type="text"
                        maxLength={120}
                        value={model}
                        onChange={(e) => setModel(e.target.value)}
                        placeholder="如 deepseek-chat / qwen-plus / gpt-4o-mini"
                        className="mt-1 min-h-10 w-full rounded-md border border-control bg-surface px-3 font-mono text-xs text-ink"
                      />
                    </label>
                  </div>

                  <label className="block text-xs font-medium text-ink">
                    API Base URL<span className="text-urgent">*</span>
                    <input
                      type="url"
                      maxLength={300}
                      value={baseUrl}
                      onChange={(e) => setBaseUrl(e.target.value)}
                      placeholder="https://api.deepseek.com（系统自动拼接 /chat/completions）"
                      className="mt-1 min-h-10 w-full rounded-md border border-control bg-surface px-3 font-mono text-xs text-ink"
                    />
                  </label>

                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label
                        htmlFor="custom-ai-api-key"
                        className="text-xs font-medium text-ink"
                      >
                        独立 API Key<span className="text-urgent">*</span>
                      </label>
                      {hasSavedCustomKey && snapshot?.custom.maskedApiKey && (
                        <div className="flex items-center gap-2 text-[11px] text-muted">
                          <span>已保存：{snapshot.custom.maskedApiKey}</span>
                          <button
                            type="button"
                            onClick={() => {
                              setClearApiKey(true);
                              setApiKeyInput("");
                            }}
                            className="inline-flex items-center gap-1 text-urgent hover:underline"
                          >
                            <Trash2 aria-hidden size={12} />
                            清除密钥
                          </button>
                        </div>
                      )}
                    </div>
                    <div className="relative">
                      <input
                        id="custom-ai-api-key"
                        type={showKey ? "text" : "password"}
                        autoComplete="off"
                        maxLength={400}
                        value={apiKeyInput}
                        onChange={(e) => {
                          setApiKeyInput(e.target.value);
                          if (clearApiKey) setClearApiKey(false);
                        }}
                        placeholder={
                          hasSavedCustomKey
                            ? "留空表示继续沿用已保存的 API Key，输入新值将覆盖"
                            : "请输入以 sk- 开头或服务商提供的 API Key"
                        }
                        className="min-h-10 w-full rounded-md border border-control bg-surface pl-3 pr-10 font-mono text-xs text-ink"
                      />
                      <button
                        type="button"
                        onClick={() => setShowKey((v) => !v)}
                        aria-label={showKey ? "隐藏 API Key" : "显示 API Key"}
                        className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1.5 text-muted hover:text-ink"
                      >
                        {showKey ? (
                          <EyeOff aria-hidden size={15} />
                        ) : (
                          <Eye aria-hidden size={15} />
                        )}
                      </button>
                    </div>
                    {clearApiKey && (
                      <p className="text-[11px] text-moderate">
                        已标记清除旧密钥；保存前请输入新的 API Key 或切换其他模式。
                      </p>
                    )}
                  </div>

                  <div className="grid gap-3 pt-1 sm:grid-cols-2 sm:items-center">
                    <label className="block text-xs font-medium text-ink">
                      请求超时时间（25–120 秒）
                      <input
                        type="number"
                        min={25}
                        max={120}
                        step={5}
                        value={timeoutSec}
                        onChange={(e) =>
                          setTimeoutSec(Number(e.target.value) || 35)
                        }
                        className="mt-1 min-h-9 w-36 rounded-md border border-control bg-surface px-3 text-meta text-ink"
                      />
                    </label>
                    <label className="inline-flex cursor-pointer items-center gap-2 pt-4 text-xs text-ink">
                      <input
                        type="checkbox"
                        checked={disableThinking}
                        onChange={(e) => setDisableThinking(e.target.checked)}
                        className="h-4 w-4 accent-primary"
                      />
                      显式关闭思考模式（thinking: disabled，降低超时率）
                    </label>
                  </div>
                </div>
              )}

              {mode === "ENV_DEFAULT" && snapshot && (
                <div className="rounded-md border border-line bg-canvas p-4 text-xs leading-6 text-muted">
                  {snapshot.env.configured ? (
                    <>
                      <p className="font-medium text-ink">
                        已检测到本地 `.env` 外部大模型配置：
                      </p>
                      <p className="mt-1 font-mono text-[11px]">
                        接口：{snapshot.env.baseUrl} · 模型：{snapshot.env.model}
                        {snapshot.env.disableThinking ? " · 已关闭思考模式" : ""}
                      </p>
                    </>
                  ) : (
                    <p>
                      当前本地 `.env` 未配置 `AI_API_KEY`，系统将使用本地确定性深度模板生成报告。如需接入外部大模型，可切换到上方「独立外部 API」直接配置。
                    </p>
                  )}
                </div>
              )}

              {/* 安全与数据最小化说明 */}
              <div className="flex items-start gap-2.5 rounded-md border border-line bg-tint/40 px-3.5 py-2.5 text-xs leading-5 text-muted">
                <ShieldCheck
                  aria-hidden
                  size={16}
                  className="mt-0.5 shrink-0 text-primary"
                />
                <p>
                  安全护栏保障：外部模型仅接收量表代码、确定性分数与高分原题摘要，
                  <strong className="text-ink">
                    绝不上传来访者姓名、联系方式或会谈简记
                  </strong>
                  ；输出均须通过数字事实核对与六大非诊断安全词过滤，异常时自动回退本地深度模板。
                </p>
              </div>

              {testResult && (
                <div
                  role="status"
                  className={`flex items-start gap-2 rounded-md border px-3.5 py-2.5 text-xs ${
                    testResult.ok
                      ? "border-primary/30 bg-tint text-primary"
                      : "border-urgent/30 bg-urgent-bg text-urgent"
                  }`}
                >
                  {testResult.ok ? (
                    <CheckCircle2 aria-hidden size={15} className="mt-0.5 shrink-0" />
                  ) : (
                    <AlertCircle aria-hidden size={15} className="mt-0.5 shrink-0" />
                  )}
                  <span>{testResult.message}</span>
                </div>
              )}

              {errorMessage && (
                <p
                  role="alert"
                  className="rounded-md border border-urgent/30 bg-urgent-bg px-3.5 py-2.5 text-xs font-medium text-urgent"
                >
                  {errorMessage}
                </p>
              )}

              {statusMessage && (
                <p
                  role="status"
                  className="rounded-md border border-primary/30 bg-tint px-3.5 py-2.5 text-xs font-medium text-primary"
                >
                  {statusMessage}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
                <div>
                  {mode !== "DISABLED" && (
                    <button
                      type="button"
                      disabled={testing || saving}
                      onClick={() => void handleTestConnection()}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-md border border-control bg-surface px-3.5 text-xs font-medium text-ink transition hover:border-primary hover:bg-tint hover:text-primary disabled:opacity-50"
                    >
                      {testing ? (
                        <Loader2 aria-hidden size={14} className="animate-spin" />
                      ) : (
                        <PlugZap aria-hidden size={14} />
                      )}
                      {testing ? "正在测试连通性…" : "测试 API 连通性"}
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="min-h-10 rounded-md border border-line bg-surface px-4 text-xs font-medium text-muted hover:border-control hover:text-ink"
                  >
                    关闭
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-md bg-primary px-4 text-xs font-medium text-white transition hover:opacity-95 disabled:opacity-50"
                  >
                    {saving ? "保存中…" : "保存设置"}
                  </button>
                </div>
              </div>
            </>
          )}
        </form>
      </div>
    </div>
  );
}
