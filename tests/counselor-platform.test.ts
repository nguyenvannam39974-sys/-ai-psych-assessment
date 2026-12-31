import { randomUUID } from "node:crypto";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { GET as getScaleCatalog } from "@/app/api/scales/route";
import { GET as getScaleByCode } from "@/app/api/scales/[code]/route";
import { POST as submitAssessment } from "@/app/api/assessments/route";
import {
  GET as getPersonalAssessment,
  POST as rebuildAssessmentReport,
} from "@/app/api/assessments/[id]/route";
import { DELETE as deletePersonalAssessment } from "@/app/api/personal/assessments/[id]/route";
import { POST as revokeConsent } from "@/app/api/consents/revoke/route";
import { GET as getBatchByCode } from "@/app/api/batches/[code]/route";
import { GET as getCounselorAuth } from "@/app/api/counselor/auth/route";
import {
  GET as listCounselorCases,
  POST as createCounselorCase,
} from "@/app/api/counselor/cases/route";
import {
  GET as getCounselorCaseDetail,
  PATCH as patchCounselorCase,
} from "@/app/api/counselor/cases/[id]/route";
import { POST as createCounselorPacket } from "@/app/api/counselor/cases/[id]/packets/route";
import {
  GET as getCounselorNotes,
  POST as createCounselorNote,
} from "@/app/api/counselor/cases/[id]/notes/route";
import { GET as exportCounselorCaseCsv } from "@/app/api/counselor/cases/[id]/export/route";
import {
  GET as getCounselorAssessmentDetail,
  POST as confirmCounselorReportReview,
} from "@/app/api/counselor/assessments/[id]/route";
import {
  GET as getAiSettings,
  PUT as updateAiSettings,
  POST as testAiSettings,
} from "@/app/api/settings/ai/route";
import { AI_PROVIDER_CONFIG_ID } from "@/lib/ai/runtime-config";
import { PersonalNavBar } from "@/components/personal/PersonalNavBar";
import { getScaleMetadata } from "@/engine/scale-registry-metadata";
import {
  buildCaseAnalytics,
  computeItemDiff,
  type AnalyticsAssessmentInput,
} from "@/lib/counselor-analytics";
import {
  CAMPUS_RESIDUAL_PATTERN,
  adaptTeacherReportForCounselor,
} from "@/lib/counselor-report-adapter";
import { buildDeterministicDeepMockJson, adaptEvaluationToDeepFacts, DeepEngineFactsSchema } from "@/lib/ai";
import { evaluateAssessment } from "@/engine";
import { prisma } from "@/lib/db";
import {
  ScaleCatalogView,
  type CatalogScaleItem,
} from "@/components/personal/ScaleCatalogView";
import {
  CounselorWorkbenchView,
  type CounselorWorkbenchViewProps,
} from "@/components/counselor/CounselorWorkbenchView";
import {
  entryListState,
  entryLoadState,
  matchesCatalogTerm,
} from "@/components/entry/entry-state";

const runTag = `plat-${randomUUID().slice(0, 8)}`;
const trackedTokens: string[] = [];
const trackedCaseIds: string[] = [];
const trackedBatchIds: string[] = [];

function makeToken(label: string) {
  const t = `${runTag}-${label}`;
  trackedTokens.push(t);
  return t;
}

function answerMap(vals: number[]) {
  return Object.fromEntries(vals.map((v, i) => [String(i + 1), v]));
}

function jsonReq(
  url: string,
  body: unknown,
  headers: Record<string, string> = {},
  method = "POST"
) {
  return new Request(`http://localhost${url}`, {
    method,
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

const idParams = (id: string) => ({ params: Promise.resolve({ id }) });

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

afterAll(async () => {
  const users = await prisma.user.findMany({
    where: { anonymousToken: { in: trackedTokens } },
    select: { id: true },
  });
  const userIds = users.map((u) => u.id);
  const assessments = await prisma.assessment.findMany({
    where: { userId: { in: userIds } },
    select: { id: true },
  });
  const assessmentIds = assessments.map((a) => a.id);

  await prisma.aiReport.deleteMany({ where: { assessmentId: { in: assessmentIds } } });
  await prisma.counselorNote.deleteMany({ where: { clientCaseId: { in: trackedCaseIds } } });
  await prisma.consentRecord.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.assessment.deleteMany({ where: { id: { in: assessmentIds } } });
  await prisma.batch.deleteMany({ where: { id: { in: trackedBatchIds } } });
  await prisma.clientCase.deleteMany({ where: { id: { in: trackedCaseIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.aiProviderConfig.deleteMany({ where: { id: AI_PROVIDER_CONFIG_ID } });
});

describe("心尺 · 咨询测评平台投入使用前全链路验收测试", () => {
  it("1. 27 套量表目录与单量表接口耗时口径一致，且专业测量元数据完备", async () => {
    const catRes = await getScaleCatalog();
    expect(catRes.status).toBe(200);
    const catJson = (await catRes.json()) as {
      total: number;
      scales: Array<{ code: string; itemCount: number; estimatedMinutes: number }>;
    };
    expect(catJson.total).toBe(27);

    const sclItem = catJson.scales.find((s) => s.code === "SCL-90")!;
    const detailRes = await getScaleByCode(
      new Request("http://localhost/api/scales/SCL-90"),
      { params: Promise.resolve({ code: "SCL-90" }) }
    );
    expect(detailRes.status).toBe(200);
    const detailJson = await detailRes.json();
    expect(detailJson.estimatedMinutes).toBe(sclItem.estimatedMinutes);
    expect(detailJson.items).toHaveLength(90);

    for (const s of catJson.scales) {
      expect(getScaleMetadata(s.code as Parameters<typeof getScaleMetadata>[0])).toBeTruthy();
    }
  });

  it("2. 现场施测幂等回执、断点恢复、防篡改复核与配置 AI_API_KEY 后自动启用受控大模型", async () => {
    // 2.1 无 Key 模式：幂等重发保持相同回执且不重复生成报告
    const token1 = makeToken("who5-idempotent");
    const payload = {
      anonymousToken: token1,
      scaleCode: "WHO-5",
      answers: answerMap([1, 2, 3, 2, 3]),
      durationSec: 65,
      eventUid: `${runTag}-evt-who5`,
    };
    const first = await submitAssessment(jsonReq("/api/assessments", payload));
    expect(first.status).toBe(201);
    const receipt = await first.json();
    expect(receipt.reportState).toBe("READY");
    expect(receipt.aiMeta.sourceKind).toBe("LOCAL_TEMPLATE");

    const repeat = await submitAssessment(jsonReq("/api/assessments", payload));
    expect(repeat.status).toBe(200);
    expect(await repeat.json()).toMatchObject({
      assessmentId: receipt.assessmentId,
      deduplicated: true,
    });
    expect(
      await prisma.aiReport.count({ where: { assessmentId: receipt.assessmentId } })
    ).toBe(1);

    // 2.2 模拟报告构建租约超时后，本人可正常检查并恢复生成
    await prisma.$transaction([
      prisma.aiReport.deleteMany({ where: { assessmentId: receipt.assessmentId } }),
      prisma.assessment.update({
        where: { id: receipt.assessmentId },
        data: {
          reportBuildState: "RUNNING",
          reportBuildToken: "expired-worker",
          reportBuildLeaseUntil: new Date(0),
        },
      }),
    ]);
    const waitingRes = await getPersonalAssessment(
      new Request(`http://localhost/api/assessments/${receipt.assessmentId}`, {
        headers: { "x-anonymous-token": token1 },
      }),
      idParams(receipt.assessmentId)
    );
    expect(waitingRes.status).toBe(202);

    const rebuiltRes = await rebuildAssessmentReport(
      new Request(`http://localhost/api/assessments/${receipt.assessmentId}`, {
        method: "POST",
        headers: { "x-anonymous-token": token1 },
      }),
      idParams(receipt.assessmentId)
    );
    expect(rebuiltRes.status).toBe(200);
    expect(await rebuiltRes.json()).toMatchObject({ reportState: "READY" });

    // 2.3 配置 AI_API_KEY 后，前端未显式传 consentAiProcessing 时自动启用受控远端大模型
    vi.stubEnv("AI_API_KEY", "sk-synthetic-live-test-key");
    const ev = evaluateAssessment({
      scaleCode: "GAD-7",
      answers: answerMap([1, 2, 1, 1, 2, 1, 1]),
      durationSec: 60,
    });
    const facts = DeepEngineFactsSchema.parse(
      adaptEvaluationToDeepFacts({ ...ev, crisisFlag: false }, "PERSONAL")
    );
    const validLlmJson = buildDeterministicDeepMockJson(facts, ev);

    const fetchMock = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: validLlmJson } }],
        }),
        { status: 200 }
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    const tokenAi = makeToken("auto-ai");
    const aiSubmit = await submitAssessment(
      jsonReq("/api/assessments", {
        anonymousToken: tokenAi,
        scaleCode: "GAD-7",
        answers: answerMap([1, 2, 1, 1, 2, 1, 1]),
        durationSec: 60,
      })
    );
    expect(aiSubmit.status).toBe(201);
    const aiReceipt = await aiSubmit.json();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(aiReceipt.aiMeta.usedMock).toBe(false);
    expect(aiReceipt.aiMeta.sourceKind).toBe("REMOTE_LLM");

    // 2.4 人为篡改库中报告为含违规诊断词与伪造分数内容，GET 必须 fail-closed 屏蔽
    await prisma.aiReport.updateMany({
      where: { assessmentId: aiReceipt.assessmentId },
      data: {
        contentJson: JSON.stringify({
          kind: "PERSONAL",
          overview: "你已确诊焦虑症，总分999分",
        }),
      },
    });
    const tamperedGet = await getPersonalAssessment(
      new Request(`http://localhost/api/assessments/${aiReceipt.assessmentId}`, {
        headers: { "x-anonymous-token": tokenAi },
      }),
      idParams(aiReceipt.assessmentId)
    );
    expect(tamperedGet.status).toBe(200);
    const tamperedJson = await tamperedGet.json();
    expect(tamperedJson.reportVerificationFailed).toBe(true);
    expect(tamperedJson.deepReport).toBeUndefined();
    expect(tamperedJson.report.state).toContain("复核未通过");
  });

  it("3. ASQ 前 4 题全否允许第 5 题正常跳过；漏答必答题触发 INCOMPLETE 止损；阳性正常完成供咨询师评估", async () => {
    const tokenSkip = makeToken("asq-skip");
    const skipRes = await submitAssessment(
      jsonReq("/api/assessments", {
        anonymousToken: tokenSkip,
        scaleCode: "ASQ",
        answers: answerMap([0, 0, 0, 0]),
        durationSec: 45,
      })
    );
    expect(skipRes.status).toBe(201);
    const skipJson = await skipRes.json();
    expect(skipJson.asqScreeningStatus).toBe("NEGATIVE");
    expect(skipJson.evaluation.validityFlags).not.toContain("INCOMPLETE");
    expect(skipJson.reportState).toBe("READY");

    const tokenMiss = makeToken("asq-miss");
    const missRes = await submitAssessment(
      jsonReq("/api/assessments", {
        anonymousToken: tokenMiss,
        scaleCode: "ASQ",
        answers: answerMap([0, 0, 0]),
        durationSec: 30,
      })
    );
    expect(missRes.status).toBe(201);
    const missJson = await missRes.json();
    expect(missJson.asqScreeningStatus).toBe("INCOMPLETE_NOT_INTERPRETABLE");
    expect(missJson.incompleteBlocked).toBe(true);

    const tokenPos = makeToken("asq-pos");
    const posRes = await submitAssessment(
      jsonReq("/api/assessments", {
        anonymousToken: tokenPos,
        scaleCode: "ASQ",
        answers: answerMap([1, 0, 0, 0, 0]),
        durationSec: 55,
      })
    );
    expect(posRes.status).toBe(201);
    const posJson = await posRes.json();
    expect(posJson.evaluation.crisisFlag).toBe(false);
    expect(posJson.asqScreeningStatus).toBe("NON_ACUTE_POSITIVE");
    expect(posJson.reportState).toBe("READY");
  });

  it("4. 咨询师工作台全流程：免登录、PII 拦截、施测包、授权隔离、纵向统计、会谈简记、撤回/删除与 CSV 导出", async () => {
    const authRes = await getCounselorAuth();
    expect(authRes.status).toBe(200);
    const authJson = await authRes.json();
    expect(authJson.authenticated).toBe(true);
    expect(authJson.counselor.id).toBeTruthy();

    // PII 身份证号与手机号严格拦截
    const piiPhoneRes = await createCounselorCase(
      jsonReq("/api/counselor/cases", { alias: "来访者电话 13800138000" })
    );
    expect(piiPhoneRes.status).toBe(400);
    const piiIdRes = await createCounselorCase(
      jsonReq("/api/counselor/cases", { caseCode: "11010119950101123X" })
    );
    expect(piiIdRes.status).toBe(400);

    // 正常新建脱敏个案
    const createRes = await createCounselorCase(
      jsonReq("/api/counselor/cases", {
        alias: "睡眠与职场压力跟进",
        tags: ["职场压力", "失眠"],
      })
    );
    expect(createRes.status).toBe(201);
    const { clientCase } = await createRes.json();
    trackedCaseIds.push(clientCase.id);
    expect(clientCase.caseCode).toMatch(/^C-\d{4}-\d{3}$/);

    // 发起 T0 与 T1 两个施测包
    const pkt0Res = await createCounselorPacket(
      jsonReq(`/api/counselor/cases/${clientCase.id}/packets`, {
        scaleCodes: ["PHQ-9", "GAD-7"],
        sessionTag: "T0 初诊前测",
      }),
      idParams(clientCase.id)
    );
    expect(pkt0Res.status).toBe(201);
    const { packet: pkt0 } = await pkt0Res.json();
    trackedBatchIds.push(pkt0.id);

    const pkt1Res = await createCounselorPacket(
      jsonReq(`/api/counselor/cases/${clientCase.id}/packets`, {
        scaleCodes: ["PHQ-9"],
        sessionTag: "T1 阶段复测",
      }),
      idParams(clientCase.id)
    );
    expect(pkt1Res.status).toBe(201);
    const { packet: pkt1 } = await pkt1Res.json();
    trackedBatchIds.push(pkt1.id);

    // 公开批次接口正常返回待测量表清单
    const clientToken = makeToken("case-client");
    const batchMetaRes = await getBatchByCode(
      new Request(
        `http://localhost/api/batches/${pkt0.accessCode}?anonymousToken=${clientToken}`
      ),
      { params: Promise.resolve({ code: pkt0.accessCode }) }
    );
    expect(batchMetaRes.status).toBe(200);
    expect((await batchMetaRes.json()).batch.scaleCount).toBe(2);

    // T0 提交 PHQ-9（授权给咨询师，总分 15）
    const t0Submit = await submitAssessment(
      jsonReq("/api/assessments", {
        anonymousToken: clientToken,
        scaleCode: "PHQ-9",
        answers: answerMap([2, 2, 3, 2, 1, 2, 2, 1, 0]),
        durationSec: 75,
        batchAccessCode: pkt0.accessCode,
        studentNo: clientCase.caseCode,
        consentShareToTeacher: true,
      })
    );
    expect(t0Submit.status).toBe(201);
    const { assessmentId: t0Id } = await t0Submit.json();

    // T0 提交 GAD-7（未勾选授权 -> 咨询师详情必须返回 403）
    const unconsentedSubmit = await submitAssessment(
      jsonReq("/api/assessments", {
        anonymousToken: clientToken,
        scaleCode: "GAD-7",
        answers: answerMap([2, 2, 1, 1, 1, 1, 1]),
        durationSec: 50,
        batchAccessCode: pkt0.accessCode,
        studentNo: clientCase.caseCode,
        consentShareToTeacher: false,
      })
    );
    expect(unconsentedSubmit.status).toBe(201);
    const { assessmentId: unconsentedId } = await unconsentedSubmit.json();

    const forbiddenDetail = await getCounselorAssessmentDetail(
      new Request(`http://localhost/api/counselor/assessments/${unconsentedId}`),
      idParams(unconsentedId)
    );
    expect(forbiddenDetail.status).toBe(403);

    // T1 提交 PHQ-9（授权给咨询师，总分 7，明显改善）
    const t1Submit = await submitAssessment(
      jsonReq("/api/assessments", {
        anonymousToken: clientToken,
        scaleCode: "PHQ-9",
        answers: answerMap([1, 1, 1, 1, 1, 1, 1, 0, 0]),
        durationSec: 65,
        batchAccessCode: pkt1.accessCode,
        studentNo: clientCase.caseCode,
        consentShareToTeacher: true,
      })
    );
    expect(t1Submit.status).toBe(201);
    const { assessmentId: t1Id } = await t1Submit.json();

    // 咨询师查看已授权单次测评详情、去校园化适配并确认审阅
    const allowedDetail = await getCounselorAssessmentDetail(
      new Request(`http://localhost/api/counselor/assessments/${t0Id}`),
      idParams(t0Id)
    );
    expect(allowedDetail.status).toBe(200);
    const detailJson = await allowedDetail.json();
    expect(detailJson.rawResponseItems).toHaveLength(9);
    const adaptedReport = adaptTeacherReportForCounselor(detailJson.deepTeacherReport);
    expect(JSON.stringify(adaptedReport)).not.toMatch(CAMPUS_RESIDUAL_PATTERN);

    const reviewRes = await confirmCounselorReportReview(
      new Request(`http://localhost/api/counselor/assessments/${t0Id}`, {
        method: "POST",
      }),
      idParams(t0Id)
    );
    expect(reviewRes.status).toBe(200);
    expect((await reviewRes.json()).reviewed).toBe(true);

    // 新增关联 t1Id 的脱敏会谈简记
    const noteRes = await createCounselorNote(
      jsonReq(`/api/counselor/cases/${clientCase.id}/notes`, {
        assessmentId: t1Id,
        sessionTag: "T1 会谈简记",
        content: "来访者本周睡眠潜伏期明显缩短，情绪趋稳（内部保密单位特征ABC）。",
      }),
      idParams(clientCase.id)
    );
    expect(noteRes.status).toBe(201);

    // 查询个案全景详情与工作台列表：仅包含 2 次已授权的 PHQ-9，纵向轨迹识别为改善
    const caseDetailRes = await getCounselorCaseDetail(
      new Request(`http://localhost/api/counselor/cases/${clientCase.id}`),
      idParams(clientCase.id)
    );
    expect(caseDetailRes.status).toBe(200);
    const caseDetailJson = await caseDetailRes.json();
    expect(caseDetailJson.assessments).toHaveLength(2);
    expect(caseDetailJson.analytics.trajectories[0].summary.delta).toBe(-8);
    expect(caseDetailJson.notes).toHaveLength(1);

    const workbenchRes = await listCounselorCases(
      new Request(`http://localhost/api/counselor/cases?search=${clientCase.caseCode}`)
    );
    expect(workbenchRes.status).toBe(200);
    expect((await workbenchRes.json()).count).toBe(1);

    // 导出脱敏 CSV：带 UTF-8 BOM，仅含 2 条授权记录，且绝不含会谈简记中的敏感自由文本
    const csvRes = await exportCounselorCaseCsv(
      new Request(`http://localhost/api/counselor/cases/${clientCase.id}/export?format=csv`),
      idParams(clientCase.id)
    );
    expect(csvRes.status).toBe(200);
    const rawBuf = Buffer.from(await csvRes.arrayBuffer());
    expect(rawBuf.subarray(0, 3).equals(Buffer.from([0xef, 0xbb, 0xbf]))).toBe(true);
    const csvText = rawBuf.toString("utf8");
    expect(csvText).toContain(clientCase.caseCode);
    expect(csvText).not.toContain("内部保密单位特征ABC");
    expect(csvText).not.toContain("GAD-7");

    // 结案归档后，会谈简记与新施测包均进入 409 只读保护
    const archiveRes = await patchCounselorCase(
      jsonReq(`/api/counselor/cases/${clientCase.id}`, { status: "ARCHIVED" }, {}, "PATCH"),
      idParams(clientCase.id)
    );
    expect(archiveRes.status).toBe(200);

    const archivedNoteRes = await createCounselorNote(
      jsonReq(`/api/counselor/cases/${clientCase.id}/notes`, {
        content: "归档后不应允许写入",
      }),
      idParams(clientCase.id)
    );
    expect(archivedNoteRes.status).toBe(409);

    // 来访者撤回 t1Id 的咨询师共享授权后，关联简记自动隐藏且单次报告返回 403
    const revokeRes = await revokeConsent(
      jsonReq("/api/consents/revoke", {
        anonymousToken: clientToken,
        assessmentId: t1Id,
        recipientRole: "COUNSELOR",
      })
    );
    expect(revokeRes.status).toBe(200);

    const notesAfterRevoke = await getCounselorNotes(
      new Request(`http://localhost/api/counselor/cases/${clientCase.id}/notes`),
      idParams(clientCase.id)
    );
    expect((await notesAfterRevoke.json()).count).toBe(0);

    const revokedDetail = await getCounselorAssessmentDetail(
      new Request(`http://localhost/api/counselor/assessments/${t1Id}`),
      idParams(t1Id)
    );
    expect(revokedDetail.status).toBe(403);

    // 来访者凭本人令牌删除未授权测评记录
    const delRes = await deletePersonalAssessment(
      new Request(
        `http://localhost/api/personal/assessments/${unconsentedId}`,
        {
          method: "DELETE",
          headers: { "x-anonymous-token": clientToken },
        }
      ),
      idParams(unconsentedId)
    );
    expect(delRes.status).toBe(200);
    expect(
      await prisma.assessment.findUnique({ where: { id: unconsentedId } })
    ).toBeNull();
  });

  it("5. 心理测量纵向口径保护（历史 WHO-5 未核实单位不混算）与原卷反向题逐题对比", () => {
    const who5Meta = getScaleMetadata("WHO-5")!;
    const legacyRow: AnalyticsAssessmentInput = {
      id: "hist-1",
      scaleCode: "WHO-5",
      scaleVersion: "1.0",
      scoreUnit: null,
      rawSumScore: null,
      totalScore: 11,
      subScoresJson: null,
      answersJson: JSON.stringify(answerMap([1, 2, 3, 2, 3])),
      riskLevel: "NONE",
      crisisFlag: false,
      validityFlagsJson: "[]",
      consentShareToTeacher: true,
      consentScope: "COUNSELOR",
      sessionTag: "旧记录",
      submittedAt: new Date("2026-01-01"),
      createdAt: new Date("2026-01-01"),
    };
    const currentRow: AnalyticsAssessmentInput = {
      ...legacyRow,
      id: "curr-2",
      totalScore: 44,
      rawSumScore: 11,
      scaleVersion: who5Meta.versionCode,
      scoreUnit: who5Meta.scoreUnit,
      sessionTag: "新记录",
      submittedAt: new Date("2026-01-15"),
    };
    const traj = buildCaseAnalytics([legacyRow, currentRow]).trajectories[0]!;
    expect(traj.summary.trendStatus).toBe("INCOMPARABLE");
    expect(traj.summary.delta).toBeNull();

    // ULS-8 第 3 题为反向计分题（1=从不 -> 计 4 分高孤独；4=一直 -> 计 1 分低孤独）
    const diff = computeItemDiff({
      scaleCode: "ULS-8",
      prev: {
        assessmentId: "u1",
        sessionTag: "T0",
        createdAt: "2026-01-01",
        answers: answerMap([3, 3, 1, 2, 2, 1, 2, 2]),
      },
      curr: {
        assessmentId: "u2",
        sessionTag: "T1",
        createdAt: "2026-01-15",
        answers: answerMap([1, 2, 4, 2, 2, 3, 1, 1]),
      },
    });
    const item3 = diff.items.find((it) => it.itemId === 3);
    expect(item3?.reverse).toBe(true);
    expect(item3?.changeDirection).toBe("IMPROVED");
  });

  it("6. 首页量表库与咨询师工作台 UI 状态机及静态渲染完备", async () => {
    expect(entryLoadState({ loading: true, failed: false, hasSnapshot: false })).toBe("loading");
    expect(entryLoadState({ loading: false, failed: true, hasSnapshot: false })).toBe("unavailable");
    expect(entryLoadState({ loading: false, failed: true, hasSnapshot: true })).toBe("stale");
    expect(entryListState("fresh", 0)).toBe("empty");
    expect(matchesCatalogTerm(["WHO-5", "幸福感"], "ｗｈｏ－５")).toBe(true);

    const noop = () => {};
    const noopAsync = async () => {};

    const loadingCatalogHtml = renderToStaticMarkup(
      createElement(ScaleCatalogView, { onStartAction: noop })
    );
    expect(loadingCatalogHtml).toContain("正在读取量表目录");
    expect(loadingCatalogHtml).toContain("进入咨询师工作台");

    const catRes = await getScaleCatalog();
    const catData = (await catRes.json()) as {
      total: number;
      scales: CatalogScaleItem[];
    };
    const readyCatalogHtml = renderToStaticMarkup(
      createElement(ScaleCatalogView, {
        initialScales: catData.scales,
        onStartAction: noop,
      })
    );
    expect(readyCatalogHtml).toContain(`共 ${catData.total} 套量表`);
    for (const s of catData.scales) {
      expect(readyCatalogHtml).toContain(`aria-label="现场施测 ${s.code}"`);
    }

    const baseWorkbenchProps: CounselorWorkbenchViewProps = {
      counselorName: "本地心理咨询师",
      kpi: null,
      cases: [],
      casesMatchFilter: true,
      activeTab: "ACTIVE",
      statusFilter: "ALL",
      searchQuery: "",
      excludeInvalid: false,
      loading: false,
      loadError: true,
      lastSuccessfulAt: null,
      onTabChange: noop,
      onStatusFilterChange: noop,
      onSearchChange: noop,
      onExcludeInvalidChange: noop,
      onReactivateCase: noopAsync,
      onRefresh: noopAsync,
    };

    const unavailableHtml = renderToStaticMarkup(
      createElement(CounselorWorkbenchView, baseWorkbenchProps)
    );
    expect(unavailableHtml).toContain("暂时无法读取个案，数量未核实");
    expect(unavailableHtml).not.toContain("没有匹配的活跃个案");

    const emptyHtml = renderToStaticMarkup(
      createElement(CounselorWorkbenchView, {
        ...baseWorkbenchProps,
        loadError: false,
        lastSuccessfulAt: "2026-12-31T00:00:00.000Z",
        kpi: {
          activeCount: 0,
          archivedCount: 0,
          recentCompletedCount: 0,
          urgentCaseCount: 0,
          deteriorationAlertCount: 0,
        },
      })
    );
    expect(emptyHtml).toContain("没有匹配的活跃个案");

    // 统一顶部导航栏同时包含量表库、咨询师工作台与外部模型设置入口
    const navHtml = renderToStaticMarkup(createElement(PersonalNavBar));
    expect(navHtml).toContain("量表库");
    expect(navHtml).toContain("咨询师工作台");
    expect(navHtml).toContain("模型设置");
  });

  it("7. 顶部模型设置区：独立外部 API 持久化、密钥脱敏、连通性测试与量表分析实时生效", async () => {
    vi.stubEnv("AI_API_KEY", "");
    vi.stubEnv("LLM_API_KEY", "");

    // 7.1 保存独立外部 API（验证末尾 /chat/completions 自动规范化且响应绝不回显明文密钥）
    const putRes = await updateAiSettings(
      jsonReq(
        "/api/settings/ai",
        {
          mode: "CUSTOM_API",
          providerLabel: "测试独立网关",
          baseUrl: "https://custom-llm.example.com/v1/chat/completions",
          apiKey: "sk-custom-secret-567890",
          model: "custom-psych-model-v1",
          timeoutMs: 45_000,
          disableThinking: true,
        },
        {},
        "PUT"
      )
    );
    expect(putRes.status).toBe(200);
    const savedSettings = await putRes.json();
    expect(savedSettings.mode).toBe("CUSTOM_API");
    expect(savedSettings.effectiveSource).toBe("CUSTOM_API");
    expect(savedSettings.effectiveActive).toBe(true);
    expect(savedSettings.effectiveModel).toBe("custom-psych-model-v1");
    expect(savedSettings.custom.baseUrl).toBe("https://custom-llm.example.com/v1");
    expect(savedSettings.custom.hasApiKey).toBe(true);
    expect(savedSettings.custom.maskedApiKey).toBe("sk-c****7890");
    expect(JSON.stringify(savedSettings)).not.toContain("sk-custom-secret-567890");

    // 7.2 仅更新模型名且不重传 apiKey，应自动沿用已保存密钥
    const patchModelRes = await updateAiSettings(
      jsonReq(
        "/api/settings/ai",
        {
          mode: "CUSTOM_API",
          model: "custom-psych-model-v2",
        },
        {},
        "PUT"
      )
    );
    expect(patchModelRes.status).toBe(200);
    const patchedSettings = await patchModelRes.json();
    expect(patchedSettings.effectiveModel).toBe("custom-psych-model-v2");
    expect(patchedSettings.custom.hasApiKey).toBe(true);

    // 7.3 连通性测试：沿用已存密钥向自定义地址发包并校验参数
    const testFetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      expect(String(url)).toBe("https://custom-llm.example.com/v1/chat/completions");
      const headers = init?.headers as Record<string, string>;
      expect(headers.Authorization).toBe("Bearer sk-custom-secret-567890");
      const body = JSON.parse(String(init?.body)) as {
        model: string;
        thinking?: { type: string };
      };
      expect(body.model).toBe("custom-psych-model-v2");
      expect(body.thinking?.type).toBe("disabled");
      return new Response(
        JSON.stringify({ choices: [{ message: { content: "OK" } }] }),
        { status: 200 }
      );
    });
    vi.stubGlobal("fetch", testFetch);

    const connRes = await testAiSettings(jsonReq("/api/settings/ai", {}));
    expect(connRes.status).toBe(200);
    const connJson = await connRes.json();
    expect(connJson.ok).toBe(true);
    expect(testFetch).toHaveBeenCalledTimes(1);

    // 7.4 在 .env 无任何 API Key 时提交量表，验证自动调用独立 API 参与深度报告分析
    const ev = evaluateAssessment({
      scaleCode: "PHQ-9",
      answers: answerMap([1, 1, 2, 1, 0, 1, 1, 0, 0]),
      durationSec: 70,
    });
    const facts = DeepEngineFactsSchema.parse(
      adaptEvaluationToDeepFacts({ ...ev, crisisFlag: false }, "PERSONAL")
    );
    const validLlmJson = buildDeterministicDeepMockJson(facts, ev);

    const reportFetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      expect(String(url)).toBe("https://custom-llm.example.com/v1/chat/completions");
      const headers = init?.headers as Record<string, string>;
      expect(headers.Authorization).toBe("Bearer sk-custom-secret-567890");
      const body = JSON.parse(String(init?.body)) as { model: string };
      expect(body.model).toBe("custom-psych-model-v2");
      return new Response(
        JSON.stringify({ choices: [{ message: { content: validLlmJson } }] }),
        { status: 200 }
      );
    });
    vi.stubGlobal("fetch", reportFetch);

    const tokenCustom = makeToken("custom-ai-submit");
    const customSubmit = await submitAssessment(
      jsonReq("/api/assessments", {
        anonymousToken: tokenCustom,
        scaleCode: "PHQ-9",
        answers: answerMap([1, 1, 2, 1, 0, 1, 1, 0, 0]),
        durationSec: 70,
      })
    );
    expect(customSubmit.status).toBe(201);
    const customReceipt = await customSubmit.json();
    expect(reportFetch).toHaveBeenCalledTimes(1);
    expect(customReceipt.aiMeta.usedMock).toBe(false);
    expect(customReceipt.aiMeta.sourceKind).toBe("REMOTE_LLM");
    expect(customReceipt.aiMeta.modelName).toBe("custom-psych-model-v2");

    // 7.5 切换为 DISABLED 后，即使 .env 配有密钥也强制走本地确定性深度模板
    vi.stubEnv("AI_API_KEY", "sk-env-should-not-be-called");
    const disableRes = await updateAiSettings(
      jsonReq("/api/settings/ai", { mode: "DISABLED" }, {}, "PUT")
    );
    expect(disableRes.status).toBe(200);
    expect((await disableRes.json()).effectiveActive).toBe(false);

    const blockedFetch = vi.fn();
    vi.stubGlobal("fetch", blockedFetch);
    const tokenDisabled = makeToken("disabled-ai-submit");
    const disabledSubmit = await submitAssessment(
      jsonReq("/api/assessments", {
        anonymousToken: tokenDisabled,
        scaleCode: "WHO-5",
        answers: answerMap([3, 3, 2, 3, 3]),
        durationSec: 50,
      })
    );
    expect(disabledSubmit.status).toBe(201);
    const disabledReceipt = await disabledSubmit.json();
    expect(blockedFetch).not.toHaveBeenCalled();
    expect(disabledReceipt.aiMeta.sourceKind).toBe("LOCAL_TEMPLATE");

    // 7.6 恢复为 ENV_DEFAULT 并检查 GET 状态
    await updateAiSettings(
      jsonReq(
        "/api/settings/ai",
        { mode: "ENV_DEFAULT", clearApiKey: true },
        {},
        "PUT"
      )
    );
    const getRes = await getAiSettings();
    expect(getRes.status).toBe(200);
    const finalSettings = await getRes.json();
    expect(finalSettings.mode).toBe("ENV_DEFAULT");
    expect(finalSettings.custom.hasApiKey).toBe(false);
  });
});
