import fs from "node:fs";
import path from "node:path";
import { evaluateAssessment, type ScaleCode } from "../src/engine";
import {
  countDeepTeacherReportChars,
  filterSafety,
  generateControlledDeepReport,
} from "../src/lib/ai";
import {
  adaptTeacherReportForCounselor,
  CAMPUS_RESIDUAL_PATTERN,
} from "../src/lib/counselor-report-adapter";

function loadDotEnv() {
  const envPath = path.resolve(process.cwd(), ".env");
  if (!fs.existsSync(envPath)) return;
  const raw = fs.readFileSync(envPath, "utf8");
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const idx = trimmed.indexOf("=");
    if (idx <= 0) continue;
    const key = trimmed.slice(0, idx).trim();
    const val = trimmed
      .slice(idx + 1)
      .trim()
      .replace(/^["']|["']$/g, "");
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

interface SyntheticCounselorSample {
  label: string;
  scaleCode: ScaleCode;
  answers: Record<string, number>;
  durationSec: number;
}

const SYNTHETIC_SAMPLES: readonly SyntheticCounselorSample[] = [
  {
    label: "成年职场来访者（合成情绪困扰样本）",
    scaleCode: "PHQ-9",
    answers: { "1": 2, "2": 2, "3": 3, "4": 2, "5": 1, "6": 2, "7": 1, "8": 1, "9": 0 },
    durationSec: 65,
  },
  {
    label: "成年家庭照护者（合成职业/照护倦怠样本）",
    scaleCode: "CBI",
    answers: Object.fromEntries(
      Array.from({ length: 19 }, (_, i) => [String(i + 1), (i % 3) * 25 + 25])
    ),
    durationSec: 110,
  },
  {
    label: "成年亲密关系探索来访者（合成依恋维度样本）",
    scaleCode: "ECR-12",
    answers: Object.fromEntries(
      Array.from({ length: 12 }, (_, i) => [String(i + 1), (i % 4) + 3])
    ),
    durationSec: 80,
  },
];

async function main() {
  loadDotEnv();
  const apiKey =
    process.env.AI_API_KEY?.trim() || process.env.LLM_API_KEY?.trim() || "";
  const baseUrl =
    process.env.AI_BASE_URL?.trim() ||
    process.env.LLM_BASE_URL?.trim() ||
    "https://api.deepseek.com";
  const model =
    process.env.AI_MODEL?.trim() ||
    process.env.LLM_MODEL?.trim() ||
    "deepseek-flash";

  if (!apiKey) {
    console.log(
      JSON.stringify({
        skipped: true,
        reason: "NO_API_KEY_CONFIGURED",
      })
    );
    return;
  }

  const results: Array<Record<string, unknown>> = [];

  for (const sample of SYNTHETIC_SAMPLES) {
    const evaluation = evaluateAssessment({
      scaleCode: sample.scaleCode,
      answers: sample.answers,
      durationSec: sample.durationSec,
    });
    const t0 = Date.now();
    const res = await generateControlledDeepReport(evaluation, "TEACHER", {
      apiKey,
      baseUrl,
      model,
      consentShareToTeacher: true,
      perspective: "COUNSELOR",
    });
    const elapsedMs = Date.now() - t0;

    let chars = 0;
    let campusResidualFound = false;
    let safetyPassed = true;
    let preview = "";

    if (res.report.kind === "TEACHER") {
      const adapted = adaptTeacherReportForCounselor(res.report);
      chars = countDeepTeacherReportChars(res.report);
      const serialized = JSON.stringify({
        ...adapted,
        highItemOriginals: adapted.highItemOriginals?.map((h) => ({
          interviewFocus: h.interviewFocus,
        })),
      });
      campusResidualFound = CAMPUS_RESIDUAL_PATTERN.test(serialized);
      safetyPassed =
        filterSafety(adapted.caseOverview ?? "").status !== "BLOCKED";
      preview = (adapted.caseOverview ?? "").slice(0, 72);
    }

    results.push({
      label: sample.label,
      scaleCode: sample.scaleCode,
      elapsedMs,
      modelName: res.modelName,
      attemptStatus: res.attemptStatus ?? "UNKNOWN",
      usedMock: res.usedMock,
      safetyStatus: res.safetyStatus,
      blockedTerms: res.blockedTerms,
      chars,
      campusResidualFound,
      safetyPassed,
      preview,
    });
  }

  const summary = {
    endpoint: baseUrl,
    model,
    disableThinking:
      (process.env.AI_DISABLE_THINKING ?? "false").trim().toLowerCase() === "true",
    totalSamples: results.length,
    firstPassCount: results.filter((r) => r.attemptStatus === "FIRST_PASS").length,
    retryPassCount: results.filter((r) => r.attemptStatus === "RETRY_PASS").length,
    fallbackCount: results.filter((r) => r.attemptStatus === "FALLBACK_DEGRADED")
      .length,
    campusResidualCount: results.filter((r) => r.campusResidualFound === true)
      .length,
    results,
  };

  console.log(JSON.stringify(summary, null, 2));
}

main().catch((err) => {
  console.error("SMOKE_ERROR:", err instanceof Error ? err.message : String(err));
  process.exit(1);
});
