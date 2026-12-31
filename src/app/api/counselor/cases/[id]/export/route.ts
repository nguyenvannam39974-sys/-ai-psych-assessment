import { NextResponse } from "next/server";
import {
  ScaleCodeSchema,
  getScaleDefinition,
  type SubscaleScore,
} from "@/engine";
import {
  COUNSELOR_SHARE_WHERE,
  checkCounselorCaseAccess,
  hasActiveCounselorConsent,
} from "@/lib/access-control";
import { prisma } from "@/lib/db";
import { requireCounselorSession } from "@/lib/counselor-auth";
import { buildCaseAnalytics } from "@/lib/counselor-analytics";
import { parseValidityFlags } from "@/lib/counselor-cases";

const RISK_LEVEL_LABELS: Readonly<Record<string, string>> = {
  CRITICAL: "显著偏高",
  HIGH: "高负荷",
  MEDIUM: "中度关注",
  LOW: "轻度波动",
  NONE: "正常范围",
};

const VALIDITY_LABELS: Readonly<Record<string, string>> = {
  TOO_FAST: "作答过快",
  STRAIGHT_LINING: "直线作答",
  INCOMPLETE: "未完成",
};

function csvCell(raw: string | number | boolean | null | undefined): string {
  const str = raw === null || raw === undefined ? "" : String(raw);
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

/**
 * GET /api/counselor/cases/[id]/export?format=csv
 * 导出单个来访者档案的最小化脱敏统计 CSV（UTF-8 BOM）
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireCounselorSession(request);
  if (auth.unauthorizedResponse) return auth.unauthorizedResponse;

  const { id } = await context.params;
  const access = await checkCounselorCaseAccess(auth.session, id, "EXPORT_CASE");
  if (access.errorResponse) return access.errorResponse;

  const { searchParams } = new URL(request.url);
  const format = searchParams.get("format")?.trim().toLowerCase() || "csv";
  const isPreview = searchParams.get("preview") === "1";
  if (format !== "csv") {
    return NextResponse.json(
      { error: "UNSUPPORTED_FORMAT", message: "当前仅支持 format=csv 导出" },
      { status: 400 }
    );
  }

  const clientCase = await prisma.clientCase.findUnique({
    where: { id },
    include: {
      assessments: {
        where: COUNSELOR_SHARE_WHERE,
        orderBy: { createdAt: "asc" },
        include: {
          batch: {
            select: { sessionTag: true },
          },
        },
      },
    },
  });

  if (!clientCase) {
    return NextResponse.json(
      { error: "NOT_FOUND", message: "未找到对应的来访者档案" },
      { status: 404 }
    );
  }

  const normalizedInputs = clientCase.assessments
    .filter((a) => hasActiveCounselorConsent(a))
    .map((a) => ({
      id: a.id,
      scaleCode: a.scaleCode,
      scaleVersion: a.scaleVersion,
      scoreUnit: a.scoreUnit,
      rawSumScore: a.rawSumScore,
      totalScore: a.totalScore,
      subScoresJson: a.subScoresJson,
      answersJson: a.answersJson,
      riskLevel: a.riskLevel,
      crisisFlag: false,
      validityFlagsJson: a.validityFlagsJson,
      consentShareToTeacher: a.consentShareToTeacher,
      consentScope: a.consentScope,
      consentRevokedAt: a.consentRevokedAt,
      isMinorUnder14: a.isMinorUnder14,
      guardianConsentConfirmed: a.guardianConsentConfirmed,
      sessionTag: a.sessionTag ?? a.batch?.sessionTag ?? null,
      submittedAt: a.submittedAt,
      createdAt: a.createdAt,
    }));

  const analytics = buildCaseAnalytics(normalizedInputs);
  const trendByScale = new Map(
    analytics.trajectories.map((t) => [t.scaleCode as string, t.summary])
  );

  const sortedAsc = [...normalizedInputs].sort(
    (a, b) =>
      (a.submittedAt ?? a.createdAt).getTime() -
      (b.submittedAt ?? b.createdAt).getTime()
  );

  const headers = [
    "脱敏编号",
    "测量节点",
    "测评时间",
    "量表",
    "总分/主要因子分",
    "负荷分级",
    "效度提示",
    "变化趋势",
  ];

  if (isPreview) {
    return NextResponse.json({
      caseCode: clientCase.caseCode,
      format: "csv",
      includedFields: headers,
      excludedSensitiveFields: [
        "真实姓名/联系方式/身份证号",
        "脱敏称呼/备注（alias）",
        "自由文本会谈简记（CounselorNote，防单位/地点/罕见事件间接识别）",
        "原始逐题作答明细",
        "未授权或已撤回授权记录",
      ],
      rowCount: sortedAsc.length,
    });
  }

  const lines: string[] = [headers.map(csvCell).join(",")];

  for (const row of sortedAsc) {
    const parsedScale = ScaleCodeSchema.safeParse(row.scaleCode);
    const scaleDef = parsedScale.success
      ? getScaleDefinition(parsedScale.data)
      : null;
    const flags = parseValidityFlags(row.validityFlagsJson);
    const isIncomplete = flags.includes("INCOMPLETE");

    let subScores: SubscaleScore[] = [];
    try {
      subScores = row.subScoresJson
        ? (JSON.parse(row.subScoresJson) as SubscaleScore[])
        : [];
    } catch {
      subScores = [];
    }

    let scoreText = "";
    if (isIncomplete) {
      scoreText = "作答不完整，不作分段评估";
    } else if (scaleDef && !scaleDef.hasTotalScore) {
      scoreText =
        subScores.length > 0
          ? subScores.map((s) => `${s.name}:${s.score}`).join(" / ")
          : "分维度计分";
    } else {
      const topSubs =
        subScores.length > 0
          ? `（${subScores
              .slice(0, 3)
              .map((s) => `${s.name}:${s.score}`)
              .join(" / ")}）`
          : "";
      scoreText = `${row.totalScore} 分${topSubs}`;
    }

    const scaleSummary = trendByScale.get(row.scaleCode);
    let trendText = "未纳入趋势统计";
    if (!isIncomplete && scaleSummary) {
      if (scaleSummary.count < 2) {
        trendText = scaleSummary.trendLabel;
      } else if (scaleSummary.delta !== null) {
        const sign = scaleSummary.delta > 0 ? "+" : "";
        trendText = `${scaleSummary.trendLabel}（初末差 ${sign}${scaleSummary.delta}）`;
      } else {
        trendText = scaleSummary.trendLabel;
      }
    }

    const timeText = (row.submittedAt ?? row.createdAt)
      .toISOString()
      .replace("T", " ")
      .slice(0, 16);

    const line = [
      clientCase.caseCode,
      row.sessionTag ?? "未标节点",
      timeText,
      row.scaleCode,
      scoreText,
      RISK_LEVEL_LABELS[row.riskLevel] ?? row.riskLevel,
      flags.length > 0
        ? flags.map((f) => VALIDITY_LABELS[f] ?? f).join("、")
        : "正常",
      trendText,
    ].map(csvCell);

    lines.push(line.join(","));
  }

  const bom = Buffer.from([0xef, 0xbb, 0xbf]);
  const bodyBuf = Buffer.concat([
    bom,
    Buffer.from(`${lines.join("\r\n")}\r\n`, "utf8"),
  ]);

  const safeFilename = clientCase.caseCode.replace(/[^A-Za-z0-9_-]/g, "_");

  return new NextResponse(bodyBuf, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="case-${safeFilename}-analytics.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
