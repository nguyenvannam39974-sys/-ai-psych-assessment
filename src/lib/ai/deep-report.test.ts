import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import {
  SCALE_LIST,
  evaluateAssessment,
  type EngineEvaluation,
  type ScaleDefinition,
} from "@/engine";
import {
  CRISIS,
  DEFAULT_AI_MODEL,
  DeepEngineFactsSchema,
  INTERVIEW_STAGES,
  adaptEvaluationToDeepFacts,
  buildDeterministicDeepMockJson,
  countDeepReportChars,
  generateControlledDeepReport,
  stripMarkdownJsonFence,
  verifyDeepReportNumbers,
  type DeepPersonalReport,
} from "@/lib/ai";
import { POST as submitAssessment } from "@/app/api/assessments/route";
import { GET as getPersonalAssessmentById } from "@/app/api/assessments/[id]/route";
import { POST as createCounselorCase } from "@/app/api/counselor/cases/route";
import { POST as createCounselorPacket } from "@/app/api/counselor/cases/[id]/packets/route";
import { GET as getCounselorAssessment } from "@/app/api/counselor/assessments/[id]/route";
import { prisma } from "@/lib/db";

type Mode = "low" | "mid" | "high";
const MODES: Mode[] = ["low", "mid", "high"];
const NO_TOTAL = new Set(["DASS-21", "IPIP-50", "ERQ", "ECR-12"]);

/** 按模式生成整套作答；危机题固定取最低选项，以便验证常规深度报告链路。 */
function scenarioAnswers(scale: ScaleDefinition, mode: Mode): Record<string, number> {
  const answers: Record<string, number> = {};
  for (const item of scale.items) {
    const values = (item.options ?? scale.defaultOptions).map((o) => o.value).sort((a, b) => a - b);
    const idx = mode === "low" ? 0 : mode === "mid" ? Math.floor((values.length - 1) / 2) : values.length - 1;
    answers[String(item.index)] = item.isCrisisItem ? values[0]! : values[idx]!;
  }
  return answers;
}

function evaluate(scale: ScaleDefinition, mode: Mode): EngineEvaluation {
  return evaluateAssessment({
    scaleCode: scale.code,
    answers: scenarioAnswers(scale, mode),
    durationSec: scale.itemCount * 5,
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("深度报告适配器：27 套量表 × 3 种作答场景 × 双视角契约", () => {
  it("适配结果全部通过 DeepEngineFactsSchema，并满足总分/分段、高分题排序与 SCL-90 附加指标约束", () => {
    for (const scale of SCALE_LIST) {
      for (const mode of MODES) {
        const ev = evaluate(scale, mode);
        for (const audience of ["PERSONAL", "TEACHER"] as const) {
          const input = adaptEvaluationToDeepFacts(
            ev,
            audience,
            audience === "TEACHER" ? { consentShareToTeacher: true } : undefined
          );
          const facts = DeepEngineFactsSchema.parse(input);
          const tag = `${scale.code}/${mode}/${audience}`;

          expect(facts.scale, tag).toBe(scale.code);
          expect((facts.totalScore === null) === (facts.position === null), tag).toBe(true);
          if (NO_TOTAL.has(scale.code)) {
            expect(facts.totalScore, tag).toBeNull();
            expect(facts.position, tag).toBeNull();
          }
          for (let i = 1; i < facts.topHighItems.length; i++) {
            const prev = facts.topHighItems[i - 1]!;
            const curr = facts.topHighItems[i]!;
            expect(prev.scoredScore ?? prev.score, tag).toBeGreaterThanOrEqual(
              curr.scoredScore ?? curr.score
            );
          }
          for (const h of facts.topHighItems) expect(typeof h.itemId).toBe("string");

          if (scale.code === "SCL-90") {
            expect(facts.factors, tag).toHaveLength(10);
            expect(facts.scl90, tag).toBeDefined();
            expect(facts.scl90!.positiveItemCount, tag).toBe(Number(ev.extraMetrics.positiveItemCount));
          } else {
            expect(facts.scl90, tag).toBeUndefined();
          }
          if (scale.code === "IPIP-50") expect(ev.riskLevel, tag).toBe("NONE");

          if (facts.kind === "PERSONAL") {
            if (facts.factors.length > 0) {
              const focus = facts.factors.filter((f) => f.focus);
              expect(focus.length, tag).toBeGreaterThanOrEqual(1);
              for (const f of focus) {
                const n = Array.from(f.whatItMeasures ?? "").length;
                expect(n, tag).toBeGreaterThanOrEqual(4);
                expect(n, tag).toBeLessThanOrEqual(140);
              }
            }
          } else {
            const stages = new Set(facts.questionOptions.map((q) => q.focus));
            for (const s of INTERVIEW_STAGES) expect(stages.has(s), tag).toBe(true);
          }
        }
      }
    }
  });

  it("危机优先、不完整止损与教师授权边界", () => {
    const phq = evaluateAssessment({
      scaleCode: "PHQ-9",
      answers: { "1": 0, "2": 0, "3": 0, "4": 0, "5": 0, "6": 0, "7": 0, "8": 0, "9": 1 },
      durationSec: 60,
    });
    expect(adaptEvaluationToDeepFacts(phq, "PERSONAL")).toEqual({ crisisFlag: true });

    const incomplete = evaluateAssessment({
      scaleCode: "PHQ-9",
      answers: { "1": 2, "2": 2, "3": 2 },
      durationSec: 30,
    });
    expect(() => adaptEvaluationToDeepFacts(incomplete, "PERSONAL")).toThrow(/INCOMPLETE_ANSWERS/);

    const ok = evaluate(SCALE_LIST[0]!, "mid");
    expect(() => adaptEvaluationToDeepFacts(ok, "TEACHER", { consentShareToTeacher: false })).toThrow(
      /TEACHER_CONSENT_REQUIRED/
    );
  });
});

describe("27 套量表确定性深度 Mock：全部通过 verifyDeepReportNumbers 并落在字数区间", () => {
  it("PERSONAL 深度报告：校验通过、字数 600–1200、绝大多数落在 750–950", async () => {
    const counts: number[] = [];
    for (const scale of SCALE_LIST) {
      for (const mode of MODES) {
        const ev = evaluate(scale, mode);
        const res = await generateControlledDeepReport(ev, "PERSONAL", { apiKey: "" });
        const tag = `${scale.code}/${mode}`;
        expect(res.report.kind, tag).toBe("PERSONAL");
        expect(res.usedMock, tag).toBe(true);
        expect(res.safetyStatus, tag).toBe("PASSED");
        expect(res.engineFacts, tag).not.toBeNull();

        const report = res.report as DeepPersonalReport;
        const n = countDeepReportChars(report);
        counts.push(n);
        expect(n, tag).toBeGreaterThanOrEqual(600);
        expect(n, tag).toBeLessThanOrEqual(1200);
        expect(report.protectiveStrengths.length, tag).toBeGreaterThanOrEqual(1);

        const again = verifyDeepReportNumbers(report, res.engineFacts);
        expect(again.status, tag).not.toBe("BLOCKED");
      }
    }
    const inTarget = counts.filter((n) => n >= 750 && n <= 950).length;
    console.log(
      `[深度 Mock 字数] 样本=${counts.length} min=${Math.min(...counts)} max=${Math.max(...counts)} 落入750-950=${inTarget}`
    );
    expect(inTarget / counts.length).toBeGreaterThanOrEqual(0.9);
  });

  it("TEACHER 深度报告：校验通过，含 4 阶段访谈提纲与高分原题", async () => {
    for (const scale of SCALE_LIST) {
      for (const mode of MODES) {
        const ev = evaluate(scale, mode);
        const res = await generateControlledDeepReport(ev, "TEACHER", {
          apiKey: "",
          consentShareToTeacher: true,
        });
        const tag = `${scale.code}/${mode}`;
        expect(res.report.kind, tag).toBe("TEACHER");
        if (res.report.kind !== "TEACHER") continue;
        expect(res.report.questions.map((q) => q.focus), tag).toEqual([...INTERVIEW_STAGES]);
        expect(res.report.highItemOriginals.length, tag).toBe(ev.topHighItems.length);
        if (res.engineFacts?.kind === "TEACHER" && res.engineFacts.patternOptions.length > 0) {
          expect(res.report.factorPatterns.length, tag).toBeGreaterThanOrEqual(1);
        } else {
          expect(res.report.factorPatterns, tag).toEqual([]);
        }
        expect(verifyDeepReportNumbers(res.report, res.engineFacts).status, tag).not.toBe("BLOCKED");
      }
    }
  });
});

describe("proseFailure() 放宽后的回归：日常中文不误杀，未绑定数字与违禁词仍拦截", () => {
  async function baseReport(): Promise<{ report: DeepPersonalReport; facts: unknown }> {
    const scale = SCALE_LIST.find((s) => s.code === "SCL-90")!;
    const res = await generateControlledDeepReport(evaluate(scale, "mid"), "PERSONAL", { apiKey: "" });
    return { report: res.report as DeepPersonalReport, facts: res.engineFacts };
  }
  const withGuide = (r: DeepPersonalReport, custom: string): DeepPersonalReport => ({
    ...r,
    limitationsAndRetest: {
      ...r.limitationsAndRetest,
      observationGuide: custom + Array.from(r.limitationsAndRetest.observationGuide).slice(0, 180).join(""),
    },
  });

  it("允许：进一步 / 一方面 / 一段时间 / 两周 / 十分 / 三餐 / 半夜 以及 PHQ、SCL、CBT 缩写", async () => {
    const { report, facts } = await baseReport();
    const custom =
      "可以进一步留意，一方面是一段时间以来的作息，另一方面是最近两周十分在意的事；三餐是否规律、半夜是否醒来，也可结合PHQ、SCL或CBT的做法来记录。";
    const result = verifyDeepReportNumbers(withGuide(report, custom), facts);
    expect(result.status).not.toBe("BLOCKED");
  });

  it("全量输出结论无不合适角色代词（27 套量表 × 3 场景 × 双视角 = 162 份报告零残留心理老师/校园/学生/咨询师等代词）", async () => {
    const forbiddenRoleOrCampus =
      /心理老师|班主任|辅导员|教务处|家校|校医院|学校心理|心理中心|校园|宿舍|室友|家长会|期末考试|课业|该生|学生|缺课|逃课|晚自习|校医|师长|心理咨询师/;

    function stripItemTexts(val: unknown, parentKey?: string): unknown {
      if (parentKey === "itemText") return "";
      if (Array.isArray(val)) return val.map((v) => stripItemTexts(v));
      if (val && typeof val === "object") {
        const out: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(val)) {
          out[k] = stripItemTexts(v, k);
        }
        return out;
      }
      return val;
    }

    for (const scale of SCALE_LIST) {
      for (const mode of MODES) {
        const ev = evaluate(scale, mode);
        for (const audience of ["PERSONAL", "TEACHER"] as const) {
          const res = await generateControlledDeepReport(ev, audience, {
            apiKey: "",
            ...(audience === "TEACHER" ? { consentShareToTeacher: true } : {}),
          });
          const serialized = JSON.stringify(stripItemTexts(res.report));
          expect(
            serialized,
            `${scale.code}/${mode}/${audience}`
          ).not.toMatch(forbiddenRoleOrCampus);
        }
      }
    }
  });

  it("仍拦截：阿拉伯数字、百分比、总分/百分位、中文数字+计量单位、诊断词、任意英文与心理老师/校园角色词", async () => {
    const { report, facts } = await baseReport();
    const bad = [
      "最近有15处细节让人在意，",
      "大约占了八成，也就是80%的时间，",
      "总分偏高说明问题比较严重，",
      "已经排在前面的百分位，",
      "这一类体验大约有五分之一，",
      "一共出现了三项明显的情况，",
      "已经可以确诊抑郁症，",
      "可以参考Google上的说法，",
      "建议尽快联系心理老师沟通，",
      "在校园宿舍环境中保持观察，",
    ];
    for (const text of bad) {
      expect(verifyDeepReportNumbers(withGuide(report, text), facts).status, text).toBe("BLOCKED");
    }
  });
});

describe("远端 LLM 失败 / 校验失败自动降级，危机短路不调用模型", () => {
  const okEval = () => evaluate(SCALE_LIST.find((s) => s.code === "GAD-7")!, "mid");

  it("远端返回违规内容：记录审计原因并降级为通过校验的确定性深度 Mock", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({ choices: [{ message: { content: JSON.stringify({ kind: "PERSONAL", overview: "已确诊抑郁症" }) } }] }),
        { status: 200 }
      )
    );
    vi.stubGlobal("fetch", fetchMock);
    const res = await generateControlledDeepReport(okEval(), "PERSONAL", { apiKey: "test-key" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(res.usedMock).toBe(true);
    expect(res.safetyStatus).toBe("FILTERED");
    expect(res.modelName).toContain("fallback-deep-mock");
    expect(res.blockedTerms.length).toBe(1);
    expect(res.report.kind).toBe("PERSONAL");
    expect(verifyDeepReportNumbers(res.report, res.engineFacts).status).not.toBe("BLOCKED");
  });

  it("远端网络异常：同样降级，不抛错", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    }));
    const res = await generateControlledDeepReport(okEval(), "TEACHER", {
      apiKey: "test-key",
      consentShareToTeacher: true,
    });
    expect(res.usedMock).toBe(true);
    expect(res.safetyStatus).toBe("FILTERED");
    expect(res.blockedTerms[0]).toContain("Failed to fetch");
    expect(res.report.kind).toBe("TEACHER");
  });

  it("危机答卷：PHQ-9 第 9 题 / SCL-90 第 15 题均短路为 CRISIS，且绝不调用远端模型", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const phq = evaluateAssessment({
      scaleCode: "PHQ-9",
      answers: { "1": 0, "2": 0, "3": 0, "4": 0, "5": 0, "6": 0, "7": 0, "8": 0, "9": 2 },
      durationSec: 60,
    });
    const scl = SCALE_LIST.find((s) => s.code === "SCL-90")!;
    const sclAnswers = scenarioAnswers(scl, "low");
    sclAnswers["15"] = 4;
    const sclEval = evaluateAssessment({ scaleCode: "SCL-90", answers: sclAnswers, durationSec: 500 });

    for (const ev of [phq, sclEval]) {
      for (const audience of ["PERSONAL", "TEACHER"] as const) {
        const res = await generateControlledDeepReport(ev, audience, { apiKey: "should-never-be-used" });
        expect(res.report).toEqual(CRISIS);
        expect(res.modelName).toBe("crisis-short-circuit");
        expect(res.engineFacts).toBeNull();
      }
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("DeepSeek V4.1 适配：默认模型为 deepseek-flash、忽略 reasoning_content、剥离 Markdown 围栏、支持关闭思考与校验失败轻量重试 1 次", async () => {
    vi.stubEnv("AI_MODEL", "");
    vi.stubEnv("LLM_MODEL", "");
    expect(DEFAULT_AI_MODEL).toBe("deepseek-flash");
    expect(stripMarkdownJsonFence("```json\n{\"a\":1}\n```")).toBe("{\"a\":1}");

    const ev = okEval();
    const facts = DeepEngineFactsSchema.parse(adaptEvaluationToDeepFacts(ev, "PERSONAL"));
    const validJson = buildDeterministicDeepMockJson(facts, ev);

    const seenBodies: Array<Record<string, unknown>> = [];
    let callCount = 0;
    const fetchMock = vi.fn(async (_url: unknown, init?: RequestInit) => {
      callCount += 1;
      seenBodies.push(JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>);
      if (callCount === 1) {
        // 第 1 次返回结构不完整（触发 INVALID_REPORT），应附带拒收原因轻量重试 1 次
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  reasoning_content: "这里含数字 999 与任意思考过程，必须被忽略",
                  content: JSON.stringify({ kind: "PERSONAL", overview: "字数过短" }),
                },
              },
            ],
          }),
          { status: 200 }
        );
      }
      // 第 2 次返回带 Markdown 围栏的合法 JSON + reasoning_content
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                reasoning_content: "思考内容应被完全忽略 12345",
                content: "```json\n" + validJson + "\n```",
              },
            },
          ],
        }),
        { status: 200 }
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    const res = await generateControlledDeepReport(ev, "PERSONAL", {
      apiKey: "test-key",
      disableThinking: true,
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(seenBodies[0]?.model).toBe("deepseek-flash");
    expect(seenBodies[0]?.response_format).toEqual({ type: "json_object" });
    expect(seenBodies[0]?.thinking).toEqual({ type: "disabled" });
    const retryMessages = seenBodies[1]?.messages as Array<{ role: string; content: string }>;
    expect(retryMessages[retryMessages.length - 1]?.content).toContain("INVALID_REPORT");

    expect(res.usedMock).toBe(false);
    expect(res.modelName).toBe("deepseek-flash");
    expect(res.safetyStatus).toBe("PASSED");
    expect(res.report.kind).toBe("PERSONAL");
  });
});

describe("V1.5 深度报告端到端 API 联调（SCL-90 / IPIP-50 / 咨询师个案报告 / 不完整止损）", () => {
  const E2E_TOKENS = [
    "deep-e2e-scl90-token",
    "deep-e2e-ipip50-token",
    "deep-e2e-incomplete-token",
  ];
  const E2E_STUDENT_NO = "DEEP5C001";
  const createdCaseIds: string[] = [];
  const createdBatchIds: string[] = [];

  afterAll(async () => {
    const users = await prisma.user.findMany({
      where: {
        OR: [
          { anonymousToken: { in: E2E_TOKENS } },
          { studentNo: E2E_STUDENT_NO },
        ],
      },
      select: { id: true },
    });
    const userIds = users.map((u) => u.id);
    if (userIds.length > 0) {
      const assessments = await prisma.assessment.findMany({
        where: { userId: { in: userIds } },
        select: { id: true },
      });
      const ids = assessments.map((a) => a.id);
      if (ids.length > 0) {
        await prisma.aiReport.deleteMany({ where: { assessmentId: { in: ids } } });
        await prisma.consentRecord.deleteMany({ where: { assessmentId: { in: ids } } });
        await prisma.assessment.deleteMany({ where: { id: { in: ids } } });
      }
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    }
    if (createdBatchIds.length > 0) {
      await prisma.batch.deleteMany({ where: { id: { in: createdBatchIds } } });
    }
    if (createdCaseIds.length > 0) {
      await prisma.clientCase.deleteMany({ where: { id: { in: createdCaseIds } } });
    }
  });

  it("POST + GET /api/assessments/[id] 与咨询师详情接口应完整返回 SCL-90 10 因子深度报告、阳性指标与 4 阶段会谈提纲", async () => {
    const caseRes = await createCounselorCase(
      new Request("http://localhost/api/counselor/cases", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ alias: "SCL-90 深度联调样本" }),
      })
    );
    expect(caseRes.status).toBe(201);
    const { clientCase } = await caseRes.json();
    createdCaseIds.push(clientCase.id);

    const pktRes = await createCounselorPacket(
      new Request(`http://localhost/api/counselor/cases/${clientCase.id}/packets`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scaleCodes: ["SCL-90"], sessionTag: "T0 初诊前测" }),
      }),
      { params: Promise.resolve({ id: clientCase.id }) }
    );
    expect(pktRes.status).toBe(201);
    const { packet } = await pktRes.json();
    createdBatchIds.push(packet.id);

    const sclScale = SCALE_LIST.find((s) => s.code === "SCL-90")!;
    const sclAnswers = scenarioAnswers(sclScale, "low");
    for (const idx of [11, 24, 63, 67, 74, 81]) sclAnswers[String(idx)] = 3;
    for (const idx of [5, 14, 20, 26, 29, 30]) sclAnswers[String(idx)] = 2;

    const submitRes = await submitAssessment(
      new Request("http://localhost/api/assessments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          anonymousToken: E2E_TOKENS[0],
          scaleCode: "SCL-90",
          answers: sclAnswers,
          durationSec: 360,
          mode: "SCHOOL",
          batchAccessCode: packet.accessCode,
          studentNo: E2E_STUDENT_NO,
          consentShareToTeacher: true,
        }),
      })
    );
    expect(submitRes.status).toBe(201);
    const submitJson = await submitRes.json();
    expect(submitJson.report.kind).toBe("PERSONAL");
    expect(submitJson.engineFacts.scale).toBe("SCL-90");

    // 1. 受测者端 GET /api/assessments/[id]
    const detailRes = await getPersonalAssessmentById(
      new Request(`http://localhost/api/assessments/${submitJson.assessmentId}`, {
        headers: { "x-anonymous-token": E2E_TOKENS[0] },
      }),
      { params: Promise.resolve({ id: submitJson.assessmentId }) }
    );
    expect(detailRes.status).toBe(200);
    const detailJson = await detailRes.json();
    expect(detailJson.reportVersion).toBe("v1.5");
    expect(detailJson.engineFacts.factors).toHaveLength(10);
    expect(detailJson.engineFacts.scl90.positiveItemCount).toBe(12);
    expect(detailJson.engineFacts.scl90.positiveMean).toBeGreaterThan(2);
    expect(
      verifyDeepReportNumbers(detailJson.deepReport, detailJson.engineFacts).status
    ).not.toBe("BLOCKED");

    // 2. 咨询师端 GET /api/counselor/assessments/[id]
    const counselorRes = await getCounselorAssessment(
      new Request(
        `http://localhost/api/counselor/assessments/${submitJson.assessmentId}`
      ),
      { params: Promise.resolve({ id: submitJson.assessmentId }) }
    );
    expect(counselorRes.status).toBe(200);
    const counselorJson = await counselorRes.json();
    expect(counselorJson.deepTeacherReport.kind).toBe("TEACHER");
    expect(counselorJson.deepTeacherReport.factorPatterns.length).toBeGreaterThanOrEqual(1);
    expect(counselorJson.deepTeacherReport.highItemOriginals.length).toBeGreaterThanOrEqual(2);
    expect(
      counselorJson.deepTeacherReport.questions.map((q: { focus: string }) => q.focus)
    ).toEqual([...INTERVIEW_STAGES]);
  });

  it("IPIP-50 端到端返回无总分非临床深度报告，不完整非危机 SCL-90 严格执行 P0-1 止损", async () => {
    const ipipScale = SCALE_LIST.find((s) => s.code === "IPIP-50")!;
    const ipipRes = await submitAssessment(
      new Request("http://localhost/api/assessments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          anonymousToken: E2E_TOKENS[1],
          scaleCode: "IPIP-50",
          answers: scenarioAnswers(ipipScale, "mid"),
          durationSec: 200,
          mode: "PERSONAL",
        }),
      })
    );
    expect(ipipRes.status).toBe(201);
    const ipipJson = await ipipRes.json();

    const ipipDetail = await getPersonalAssessmentById(
      new Request(`http://localhost/api/assessments/${ipipJson.assessmentId}`, {headers:{"x-anonymous-token": E2E_TOKENS[1]}}),
      { params: Promise.resolve({ id: ipipJson.assessmentId }) }
    );
    expect(ipipDetail.status).toBe(200);
    const ipipDetailJson = await ipipDetail.json();
    expect(ipipDetailJson.reportVersion).toBe("v1.5");
    expect(ipipDetailJson.engineFacts.totalScore).toBeNull();
    expect(ipipDetailJson.engineFacts.position).toBeNull();
    expect(ipipDetailJson.engineFacts.factors).toHaveLength(5);
    expect(
      verifyDeepReportNumbers(
        ipipDetailJson.deepReport,
        ipipDetailJson.engineFacts
      ).status
    ).not.toBe("BLOCKED");

    // 不完整非危机 SCL-90：P0-1 止损，不落库 AiReport
    const incRes = await submitAssessment(
      new Request("http://localhost/api/assessments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          anonymousToken: E2E_TOKENS[2],
          scaleCode: "SCL-90",
          answers: { "1": 3, "2": 3, "3": 2 },
          durationSec: 30,
          mode: "PERSONAL",
        }),
      })
    );
    expect(incRes.status).toBe(201);
    const incJson = await incRes.json();
    expect(incJson.incompleteBlocked).toBe(true);
    expect(incJson.report).toBeNull();
    const dbReports = await prisma.aiReport.findMany({
      where: { assessmentId: incJson.assessmentId },
    });
    expect(dbReports).toHaveLength(0);
  });
});
