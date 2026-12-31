import { getScaleDefinition, ScaleCodeSchema } from "@/engine";
import { buildRawResponseItems, type RawResponseItem } from "./raw-responses";

/**
 * 单次量表原始数据导出元信息（支持 CSV 与 JSON 两种格式）
 */
export interface ScaleRawDataExportInput {
  caseCode?: string | null;
  sessionTag?: string | null;
  assessedAt: string;
  scaleCode: string;
  scaleName: string;
  totalScore: number | null;
  position?: string | null;
  durationSec?: number | null;
  validityFlags?: readonly string[];
  subScores?: ReadonlyArray<{
    key?: string;
    name: string;
    score: number | null;
    label?: string;
  }>;
  /** 可直接传入已组装的逐题明细；未传时可基于 answers 自动确定性组装 */
  rawItems?: readonly RawResponseItem[];
  answers?: Record<string, number>;
}

const VALIDITY_LABEL_MAP: Readonly<Record<string, string>> = {
  TOO_FAST: "用时较短",
  STRAIGHT_LINING: "连续相同选项",
  INCOMPLETE: "存在未作答题",
};

/**
 * CSV 单元格安全转义：
 * - 统一转义双引号与换行；
 * - 对以 =/+/-/@ 开头的非纯数值文本加单引号防 Excel 公式注入。
 */
function escapeCsvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  const raw = String(value);
  const isPlainNumber = /^-?\d+(?:\.\d+)?$/.test(raw);
  const safe =
    !isPlainNumber && /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function sanitizeFileSegment(text: string): string {
  return text
    .trim()
    .replace(/[^a-zA-Z0-9\u4e00-\u9fa5_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

/**
 * 解析并补全该次量表的 1..N 逐题原始明细
 */
export function resolveRawResponseItems(
  input: ScaleRawDataExportInput
): RawResponseItem[] {
  if (input.rawItems && input.rawItems.length > 0) {
    return [...input.rawItems];
  }
  const parsed = ScaleCodeSchema.safeParse(input.scaleCode);
  if (!parsed.success || !input.answers) {
    return [];
  }
  const scale = getScaleDefinition(parsed.data);
  return buildRawResponseItems(scale, input.answers, new Set<number>());
}

/**
 * 生成带 UTF-8 BOM 的单次量表逐题原始数据 CSV（Excel / SPSS / R 可直接打开不乱码）
 */
export function buildScaleRawDataCsv(input: ScaleRawDataExportInput): string {
  const items = resolveRawResponseItems(input);
  const validityText = (input.validityFlags ?? [])
    .map((f) => VALIDITY_LABEL_MAP[f] ?? f)
    .join(" / ");
  const caseLabel = input.caseCode?.trim() || "现场施测";
  const sessionLabel = input.sessionTag?.trim() || "";
  const totalLabel = input.totalScore === null ? "" : input.totalScore;
  const durationLabel =
    typeof input.durationSec === "number" && Number.isFinite(input.durationSec)
      ? input.durationSec
      : "";

  const headers = [
    "个案编号",
    "测量节点",
    "测评时间",
    "量表代码",
    "量表名称",
    "总分",
    "分段",
    "耗时(秒)",
    "效度标记",
    "题号",
    "量表原题",
    "原始分",
    "所选选项",
    "计分方向",
    "折算分",
    "所属维度",
    "高分标记",
  ];

  const rows: string[] = [headers.map(escapeCsvCell).join(",")];

  if (items.length === 0) {
    rows.push(
      [
        caseLabel,
        sessionLabel,
        input.assessedAt,
        input.scaleCode,
        input.scaleName,
        totalLabel,
        input.position ?? "",
        durationLabel,
        validityText,
        "",
        "无逐题明细记录",
        "",
        "",
        "",
        "",
        "",
        "",
      ]
        .map(escapeCsvCell)
        .join(",")
    );
  } else {
    for (const item of items) {
      rows.push(
        [
          caseLabel,
          sessionLabel,
          input.assessedAt,
          input.scaleCode,
          input.scaleName,
          totalLabel,
          input.position ?? "",
          durationLabel,
          validityText,
          item.itemId,
          item.prompt,
          item.rawScore === null ? "" : item.rawScore,
          item.optionLabel ?? (item.rawScore === null ? "未作答" : ""),
          item.reverse ? "反向计分" : "正向计分",
          item.scoredScore === null ? "" : item.scoredScore,
          item.factorName ?? "",
          item.isHighItem ? "是" : "",
        ]
          .map(escapeCsvCell)
          .join(",")
      );
    }
  }

  return "\uFEFF" + rows.join("\r\n");
}

/**
 * 生成结构化 JSON 格式的单次量表原始数据（含汇总元数据、各维度分及逐题作答）
 */
export function buildScaleRawDataJson(input: ScaleRawDataExportInput): string {
  const items = resolveRawResponseItems(input);
  const payload = {
    exportedAt: new Date().toISOString(),
    caseCode: input.caseCode?.trim() || null,
    sessionTag: input.sessionTag?.trim() || null,
    assessedAt: input.assessedAt,
    scaleCode: input.scaleCode,
    scaleName: input.scaleName,
    totalScore: input.totalScore,
    position: input.position ?? null,
    durationSec: input.durationSec ?? null,
    validityFlags: [...(input.validityFlags ?? [])],
    subScores: (input.subScores ?? []).map((s) => ({
      ...(s.key ? { key: s.key } : {}),
      name: s.name,
      score: s.score,
      ...(s.label ? { position: s.label } : {}),
    })),
    rawResponses: items.map((it) => ({
      itemId: it.itemId,
      prompt: it.prompt,
      rawScore: it.rawScore,
      optionLabel: it.optionLabel,
      reverse: it.reverse,
      scoredScore: it.scoredScore,
      factorName: it.factorName,
      isHighItem: it.isHighItem,
    })),
  };
  return JSON.stringify(payload, null, 2);
}

function buildExportFilename(
  input: ScaleRawDataExportInput,
  ext: "csv" | "json"
): string {
  const parts: string[] = [];
  if (input.caseCode?.trim()) {
    parts.push(sanitizeFileSegment(input.caseCode));
  }
  parts.push(sanitizeFileSegment(input.scaleCode || "scale"));
  const datePart = sanitizeFileSegment(
    input.assessedAt.replace("T", "_").slice(0, 10) || "record"
  );
  parts.push(datePart);
  parts.push("raw");
  return `${parts.filter(Boolean).join("_")}.${ext}`;
}

function triggerBrowserDownload(
  content: string,
  filename: string,
  mimeType: string
): void {
  if (typeof window === "undefined") return;
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** 一键下载单次量表原始数据 CSV */
export function downloadScaleRawCsv(input: ScaleRawDataExportInput): string {
  const filename = buildExportFilename(input, "csv");
  const csv = buildScaleRawDataCsv(input);
  triggerBrowserDownload(csv, filename, "text/csv;charset=utf-8");
  return filename;
}

/** 一键下载单次量表原始数据 JSON */
export function downloadScaleRawJson(input: ScaleRawDataExportInput): string {
  const filename = buildExportFilename(input, "json");
  const json = buildScaleRawDataJson(input);
  triggerBrowserDownload(json, filename, "application/json;charset=utf-8");
  return filename;
}
