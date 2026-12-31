import { PrismaClient } from "@prisma/client";
import { evaluateAssessment, type ScaleCode } from "../src/engine";
import { getScaleMetadata } from "../src/engine/scale-registry-metadata";
import { generateControlledDeepReport } from "../src/lib/ai";

const prisma = new PrismaClient();

function toAnswerMap(values: number[]): Record<string, number> {
  return Object.fromEntries(values.map((v, i) => [String(i + 1), v]));
}

async function seedAssessment(params: {
  userId: string;
  batchId: string;
  clientCaseId: string;
  sessionTag: string;
  scaleCode: ScaleCode;
  answers: number[];
  durationSec: number;
  daysAgo: number;
  eventUid: string;
}) {
  const existing = await prisma.assessment.findUnique({
    where: { eventUid: params.eventUid },
  });
  if (existing) return existing;

  const answerMap = toAnswerMap(params.answers);
  const rawEval = evaluateAssessment({
    scaleCode: params.scaleCode,
    answers: answerMap,
    durationSec: params.durationSec,
  });
  const evaluation = { ...rawEval, crisisFlag: false };
  const meta = getScaleMetadata(params.scaleCode);
  const submittedAt = new Date(Date.now() - params.daysAgo * 86_400_000);

  const [personalRep, counselorRep] = await Promise.all([
    generateControlledDeepReport(evaluation, "PERSONAL", { apiKey: "" }),
    generateControlledDeepReport(evaluation, "TEACHER", {
      apiKey: "",
      consentShareToTeacher: true,
      perspective: "COUNSELOR",
    }),
  ]);

  return prisma.assessment.create({
    data: {
      userId: params.userId,
      batchId: params.batchId,
      clientCaseId: params.clientCaseId,
      sessionTag: params.sessionTag,
      mode: "SCHOOL",
      scaleCode: params.scaleCode,
      scaleVersion: meta?.versionCode ?? "1.0",
      answersJson: JSON.stringify(answerMap),
      totalScore: evaluation.persistedTotalScore,
      rawSumScore: evaluation.rawTotalScore,
      scoreUnit: meta?.scoreUnit ?? null,
      subScoresJson: JSON.stringify(evaluation.subScores),
      evaluationSnapshotJson: JSON.stringify(evaluation),
      riskLevel: evaluation.riskLevel,
      crisisFlag: false,
      durationSec: params.durationSec,
      validityFlagsJson: JSON.stringify(evaluation.validityFlags),
      consentShareToTeacher: true,
      consentScope: "COUNSELOR",
      consentAiProcessing: false,
      eventUid: params.eventUid,
      engineVersion: evaluation.engineVersion,
      status: "COMPLETED",
      submittedAt,
      createdAt: submittedAt,
      reportBuildState: "READY",
      aiReports: {
        create: [
          {
            audience: "PERSONAL",
            summary: personalRep.summary,
            contentJson: JSON.stringify(personalRep.report),
            modelName: personalRep.modelName,
            sourceKind: "LOCAL_TEMPLATE",
            promptVersion: personalRep.promptVersion,
            safetyStatus: personalRep.safetyStatus,
          },
          {
            audience: "COUNSELOR",
            summary: counselorRep.summary,
            contentJson: JSON.stringify(counselorRep.report),
            modelName: counselorRep.modelName,
            sourceKind: "LOCAL_TEMPLATE",
            promptVersion: counselorRep.promptVersion,
            safetyStatus: counselorRep.safetyStatus,
          },
        ],
      },
    },
  });
}

async function main() {
  const counselor = await prisma.user.upsert({
    where: { studentNo: "LOCAL-COUNSELOR" },
    update: {},
    create: {
      role: "COUNSELOR",
      name: process.env.COUNSELOR_DISPLAY_NAME?.trim() || "本地心理咨询师",
      studentNo: "LOCAL-COUNSELOR",
      anonymousToken: "counselor-local-default",
      schoolName:
        process.env.COUNSELOR_PRACTICE_NAME?.trim() || "本地心理咨询工作区",
    },
  });

  const client1 = await prisma.user.upsert({
    where: { anonymousToken: "seed-client-c001" },
    update: {},
    create: {
      role: "STUDENT",
      name: "受测者 C-***01",
      studentNo: "C-2026-001",
      anonymousToken: "seed-client-c001",
    },
  });

  const case1 = await prisma.clientCase.upsert({
    where: { caseCode: "C-2026-001" },
    update: {},
    create: {
      caseCode: "C-2026-001",
      alias: "职场压力与睡眠节律调整（演示样本）",
      status: "ACTIVE",
      tagsJson: JSON.stringify(["职场压力", "睡眠困扰"]),
      ownerCounselorId: counselor.id,
      organizationName: counselor.schoolName,
    },
  });

  const batch1 = await prisma.batch.upsert({
    where: { accessCode: "CASE-DEMO01" },
    update: {},
    create: {
      title: "C-2026-001 · 阶段评估包",
      schoolName: counselor.schoolName ?? "本地心理咨询工作区",
      mode: "CASE_PRETEST",
      scaleCodesJson: JSON.stringify(["PHQ-9", "GAD-7"]),
      scaleCodes: JSON.stringify(["PHQ-9", "GAD-7"]),
      caseRef: case1.caseCode,
      clientCaseId: case1.id,
      sessionTag: "T0 初诊前测",
      accessCode: "CASE-DEMO01",
      status: "ACTIVE",
      creatorId: counselor.id,
    },
  });

  await seedAssessment({
    userId: client1.id,
    batchId: batch1.id,
    clientCaseId: case1.id,
    sessionTag: "T0 初诊前测",
    scaleCode: "PHQ-9",
    answers: [2, 2, 3, 2, 1, 2, 1, 1, 0],
    durationSec: 65,
    daysAgo: 14,
    eventUid: "SEED-C001-T0-PHQ9",
  });

  await seedAssessment({
    userId: client1.id,
    batchId: batch1.id,
    clientCaseId: case1.id,
    sessionTag: "T1 第3次会谈复测",
    scaleCode: "PHQ-9",
    answers: [1, 1, 2, 1, 1, 1, 0, 0, 0],
    durationSec: 58,
    daysAgo: 2,
    eventUid: "SEED-C001-T1-PHQ9",
  });

  const noteCount = await prisma.counselorNote.count({
    where: { clientCaseId: case1.id },
  });
  if (noteCount === 0) {
    await prisma.counselorNote.create({
      data: {
        clientCaseId: case1.id,
        sessionTag: "T1 第3次会谈简记",
        authorId: counselor.id,
        authorName: counselor.name,
        content:
          "（演示脱敏简记）来访者反馈近两周规律作息练习执行较稳定，入睡潜伏期缩短，后续继续巩固工作边界与睡前放松流程。",
      },
    });
  }

  console.log("演示个案种子数据初始化完成（C-2026-001）。");
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
