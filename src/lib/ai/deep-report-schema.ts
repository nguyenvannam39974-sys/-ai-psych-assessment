import { z } from "zod";

export const CRISIS = Object.freeze({
  kind: "CRISIS",
  message: "已触发安全拦截，中止常规解读",
} as const);

export const DeepCrisisReportSchema = z.object({
  kind: z.literal(CRISIS.kind),
  message: z.literal(CRISIS.message),
}).strict();
export type DeepCrisisReport = z.infer<typeof DeepCrisisReportSchema>;

const lengthOf = (s: string) => Array.from(s.replace(/\s/gu, "")).length;
const text = (max = 320, min = 1) =>
  z.string().max(max * 2).refine(s => s.trim() === s && lengthOf(s) >= min && lengthOf(s) <= max,
    { message: "文本为空、边界含空白或字数超限" });
const unique = (xs: string[]) => new Set(xs.map(x => x.normalize("NFKC").trim())).size === xs.length;
const number = z.number().finite();
const name = text(80);
const keyId = z.string().regex(/^[A-Za-z0-9_.:-]{1,64}$/);
const flag = z.enum(["TOO_FAST", "STRAIGHT_LINING", "INCOMPLETE"]);
const validityFlags = z.array(flag).max(3).refine(unique);

const item = z.object({
  itemId: keyId,
  itemText: text(500),
  /** 原始选项分值（供明确展示用户当时所选选项分） */
  score: number,
  /** 反向计分题换算后的计分方向分值（困扰/特质强度排序依据，非反向题可省略） */
  scoredScore: number.optional(),
  /** 是否为反向计分题 */
  reverse: z.boolean().optional(),
}).strict();
const action = z.object({ action: text(240, 8), evidenceRef: text(128) }).strict();
const actionPlan = z.object({
  today10Min: action,
  twoWeekHabits: action,
  whenToSeekHelp: action,
}).strict().refine(p => unique(Object.values(p).map(a => a.action)), "各阶段行动不能重复");
const limits = z.object({ limitations: text(260, 10), retest: text(160, 4) }).strict();
const breakdown = z.object({
  factorName: name,
  scoreLabel: text(180),
  whatItMeasures: text(140, 4),
  currentPattern: text(180, 10),
  dailyImpact: text(180, 10),
}).strict();
const highlight = item.extend({ explanation: text(200, 15) }).strict();

// rawScore 是引擎给出的量表总分，绝不以因子分求和。无总分时两个字段都为 null。
const score = z.object({ scale: name, rawScore: number.nullable(), position: text(120).nullable() }).strict()
  .refine(s => (s.rawScore === null) === (s.position === null), "总分与分段必须同时存在或缺省");
const personal = z.object({
  kind: z.literal("PERSONAL"),
  score,
  overview: text(260, 120),
  factorBreakdowns: z.array(breakdown).max(32).refine(xs => unique(xs.map(x => x.factorName))),
  // 少于两项只允许在引擎确实缺项时通过事实校验，严禁用低分题补齐。
  highItemHighlights: z.array(highlight).max(3).refine(xs => unique(xs.map(x => x.itemId))),
  protectiveStrengths: z.array(text(200, 8)).min(1).max(3).refine(unique),
  actionPlan,
  limitationsAndRetest: limits.extend({ observationGuide: text(360, 30) }).strict(),
}).strict();

export type DeepPersonalReport = z.infer<typeof personal>;

// 只计可读解读，含标点，不计空白、题干、分数、字段名、因子标题与出处。
export function countDeepReportChars(r: DeepPersonalReport): number {
  return lengthOf([
    r.overview,
    ...r.factorBreakdowns.flatMap(f => [f.whatItMeasures, f.currentPattern, f.dailyImpact]),
    ...r.highItemHighlights.map(i => i.explanation),
    ...r.protectiveStrengths,
    ...Object.values(r.actionPlan).map(a => a.action),
    r.limitationsAndRetest.limitations, r.limitationsAndRetest.observationGuide, r.limitationsAndRetest.retest,
  ].join(""));
}

export const DeepPersonalReportSchema = personal.superRefine((r, ctx) => {
  const n = countDeepReportChars(r);
  if (n < 600 || n > 1200) ctx.addIssue({ code: "custom", message: "解读正文须为 600–1200 字" });
});

export const INTERVIEW_STAGES = ["建立关系", "澄清高分项", "评估社会功能", "确认支持系统"] as const;

const legacyQuestion = <T extends typeof INTERVIEW_STAGES[number]>(focus: T) => z.object({
  focus: z.literal(focus),
  question: text(180, 5).refine(s => /[？?]$/u.test(s)),
}).strict();
const legacyQuestions = z.tuple([
  legacyQuestion(INTERVIEW_STAGES[0]), legacyQuestion(INTERVIEW_STAGES[1]),
  legacyQuestion(INTERVIEW_STAGES[2]), legacyQuestion(INTERVIEW_STAGES[3]),
]).refine(xs => unique(xs.map(x => x.question)), "提问不能重复");

const deepTeacherQuestion = <T extends typeof INTERVIEW_STAGES[number]>(focus: T) => z.object({
  focus: z.literal(focus),
  question: text(180, 5).refine(s => /[？?]$/u.test(s)),
  purpose: text(60, 15),
  watchFor: text(80, 15),
}).strict();
const deepTeacherQuestions = z.tuple([
  deepTeacherQuestion(INTERVIEW_STAGES[0]), deepTeacherQuestion(INTERVIEW_STAGES[1]),
  deepTeacherQuestion(INTERVIEW_STAGES[2]), deepTeacherQuestion(INTERVIEW_STAGES[3]),
]).refine(xs => unique(xs.map(x => x.question)), "提问不能重复");

const factorPattern = z.object({
  factorNames: z.array(name).min(2).max(5).refine(unique),
  prompt: text(240, 8),
}).strict();

const teacherFactorInterpretation = z.object({
  factorKey: keyId,
  factorName: name,
  whatItMeasures: text(140, 4),
  campusObservation: text(180, 10),
  hypothesisToVerify: text(180, 10),
}).strict();

const teacherHighItem = item.extend({
  interviewFocus: text(100, 20),
}).strict();

const teacherProtectiveResource = z.object({
  sourceType: z.enum(["OBSERVED", "CONDITIONAL_CUE"]),
  text: text(200, 8),
}).strict();

const teacherFollowUpPlan = z.object({
  immediateActions: z.array(text(200, 8)).min(1).max(3).refine(unique),
  campusSupport: z.array(text(200, 8)).min(1).max(3).refine(unique),
  referralTriggers: z.array(text(240, 8)).min(1).max(2).refine(unique),
}).strict();

const teacherLimitations = z.object({
  retestWindow: text(160, 4),
  validityNote: text(260, 8),
  nonDiagnosticNote: text(260, 10),
}).strict();

const teacherFields = {
  validityFlags,
  validityInterpretation: text(),
  riskLevel: z.enum(["NORMAL", "WATCH", "URGENT"]),
  riskFocus: z.array(text()).max(12).refine(unique),
  referralCriteria: z.array(text()).min(1).max(8).refine(unique),
};

/** 兼容已落库的旧版 V1.5 精简教师报告（仅用于 GET 回退校验渲染） */
export const LegacyDeepTeacherReportSchema = z.object({
  kind: z.literal("TEACHER"),
  score,
  ...teacherFields,
  factorScores: z.array(z.object({
    name, score: number.nullable(), position: text(120),
  }).strict()).max(32).refine(xs => unique(xs.map(x => x.name))),
  factorPatterns: z.array(factorPattern).max(4).refine(xs => unique(xs.map(x => x.prompt))),
  highItemOriginals: z.array(item).max(100).refine(xs => unique(xs.map(x => x.itemId))),
  questions: legacyQuestions,
}).strict();
export type LegacyDeepTeacherReport = z.infer<typeof LegacyDeepTeacherReportSchema>;

/** Task 5E 升级版：与个人端同等深度与完整度的教师个案辅助报告 */
const teacher = z.object({
  kind: z.literal("TEACHER"),
  score,
  ...teacherFields,
  caseOverview: text(260, 120),
  factorScores: z.array(z.object({
    name, score: number.nullable(), position: text(120),
  }).strict()).max(32).refine(xs => unique(xs.map(x => x.name))),
  factorInterpretations: z.array(teacherFactorInterpretation)
    .max(10)
    .refine(xs => unique(xs.map(x => x.factorKey)) && unique(xs.map(x => x.factorName))),
  factorPatterns: z.array(factorPattern).max(4).refine(xs => unique(xs.map(x => x.prompt))),
  highItemOriginals: z.array(teacherHighItem).max(100).refine(xs => unique(xs.map(x => x.itemId))),
  protectiveResources: z.array(teacherProtectiveResource).min(1).max(3)
    .refine(xs => unique(xs.map(x => x.text))),
  // 保持 V1 老师端 questions 的 focus / question 读取方式，并补充每阶段 purpose / watchFor。
  questions: deepTeacherQuestions,
  followUpPlan: teacherFollowUpPlan,
  limitationsAndRetest: teacherLimitations,
}).strict();

export type DeepTeacherReport = z.infer<typeof teacher>;

/** 统计教师版深度报告可读解读正文总字数（含标点，不计空白、原题干、分数、字段名与标题）。 */
export function countDeepTeacherReportChars(r: DeepTeacherReport): number {
  return lengthOf([
    r.caseOverview,
    ...r.factorInterpretations.flatMap(f => [f.whatItMeasures, f.campusObservation, f.hypothesisToVerify]),
    ...r.factorPatterns.map(p => p.prompt),
    ...r.highItemOriginals.map(h => h.interviewFocus),
    ...r.protectiveResources.map(p => p.text),
    ...r.questions.flatMap(q => [q.question, q.purpose, q.watchFor]),
    ...r.followUpPlan.immediateActions,
    ...r.followUpPlan.campusSupport,
    ...r.followUpPlan.referralTriggers,
    r.limitationsAndRetest.retestWindow,
    r.limitationsAndRetest.validityNote,
    r.limitationsAndRetest.nonDiagnosticNote,
  ].join(""));
}

export const DeepTeacherReportSchema = teacher.superRefine((r, ctx) => {
  const n = countDeepTeacherReportChars(r);
  if (n < 700 || n > 1300) ctx.addIssue({ code: "custom", message: "教师报告解读正文须为 700–1300 字" });
});

export type DeepReport = DeepPersonalReport | DeepTeacherReport | z.infer<typeof DeepCrisisReportSchema>;
export const DeepReportSchema = z.union([DeepPersonalReportSchema, DeepTeacherReportSchema, DeepCrisisReportSchema]);

// 适配层只投影可信计分输出和已审核内容。勿传姓名、自由输入、学号或病例标识。
// score 为最终展示分，min/max 为该版本实际量程。focus 由引擎按本次结果指定。
const factor = z.object({
  key: keyId.optional(),
  name, score: number.nullable(), min: number, max: number, position: text(120),
  focus: z.boolean().default(false), whatItMeasures: text(140, 4).optional(),
}).strict().refine(f => f.max > f.min && Number.isFinite(f.max - f.min)
  && (f.score === null || (f.score >= f.min && f.score <= f.max))
  && (!f.focus || (f.score !== null && !!f.whatItMeasures)), "因子量程、分数或焦点说明无效");

const base = {
  crisisFlag: z.literal(false),
  scale: name,
  totalScore: number.nullable(),
  position: text(120).nullable(),
  factors: z.array(factor).max(32).refine(xs => unique(xs.map(x => x.name))),
  validityFlags,
  // 引擎按计分方向（困扰/特质强度，优先使用 scoredScore，缺省回退 score）降序传入，严禁按原始分重排挤出反向题。
  topHighItems: z.array(item).max(100).refine(xs => unique(xs.map(x => x.itemId))
    && xs.every((x, i) => i === 0 || (xs[i - 1]!.scoredScore ?? xs[i - 1]!.score) >= (x.scoredScore ?? x.score)),
    "条目重复或未按计分方向降序排列"),
  scl90: z.object({
    positiveItemCount: z.number().int().min(0).max(90),
    positiveMean: number.nonnegative().nullable(),
  }).strict().refine(s => s.positiveItemCount === 0
    ? s.positiveMean === null || s.positiveMean === 0 : s.positiveMean !== null).optional(),
};
const options = z.array(action).min(1).max(12);
const personalFacts = z.object({
  ...base, kind: z.literal("PERSONAL"),
  /** 引擎确定的风险分级（用于整份个人报告高风险求助时效一致性全字段校验，缺省时兼容旧事实包） */
  riskLevel: z.enum(["NONE", "LOW", "MEDIUM", "HIGH", "CRITICAL"]).optional(),
  // 无直接证据时只提供条件性、可自行核实的资源描述。
  strengthOptions: z.array(text(200, 8)).min(1).max(12).refine(unique),
  actionOptions: z.object({ today10Min: options, twoWeekHabits: options, whenToSeekHelp: options }).strict(),
  limitationsAndRetest: limits,
}).strict();

const teacherFollowUpOptionsSchema = z.object({
  immediateActions: z.array(text(200, 8)).min(1).max(6).refine(unique),
  campusSupport: z.array(text(200, 8)).min(1).max(6).refine(unique),
  referralTriggers: z.array(text(240, 8)).min(1).max(4).refine(unique),
}).strict();

const teacherFacts = z.object({
  ...base, ...teacherFields, kind: z.literal("TEACHER"),
  consentShareToTeacher: z.literal(true),
  patternOptions: z.array(factorPattern).max(16),
  questionOptions: z.array(z.union([
    deepTeacherQuestion(INTERVIEW_STAGES[0]), deepTeacherQuestion(INTERVIEW_STAGES[1]),
    deepTeacherQuestion(INTERVIEW_STAGES[2]), deepTeacherQuestion(INTERVIEW_STAGES[3]),
  ])).min(4).max(24),
  protectiveResourceOptions: z.array(teacherProtectiveResource).min(1).max(12)
    .refine(xs => unique(xs.map(x => x.text))),
  teacherFollowUpOptions: teacherFollowUpOptionsSchema,
  teacherLimitationsAndRetest: teacherLimitations,
}).strict();

export const DeepEngineFactsSchema = z.discriminatedUnion("kind", [personalFacts, teacherFacts])
  .superRefine((s, ctx) => {
    const issue = (message: string) => ctx.addIssue({ code: "custom", message });
    const code = s.scale.toUpperCase().replace(/[-_\s]/g, "");
    if ((s.totalScore === null) !== (s.position === null) || (s.totalScore === null && !s.factors.length))
      issue("缺少有效计分结构");
    if (code === "DASS21" && (s.totalScore !== null || s.factors.length !== 3))
      issue("DASS-21 仅接收三个展示分，不接收总分");
    if (code === "IPIP50" && (s.factors.length !== 5 || s.totalScore !== null))
      issue("IPIP-50 按五维分别展示");
    if (code === "SCL90" ? s.factors.length !== 10 || !s.scl90 : !!s.scl90)
      issue("请核对 SCL-90 因子与阳性统计");
    if (s.kind === "PERSONAL" && s.factors.some(f => f.score !== null) && !s.factors.some(f => f.focus))
      issue("请由引擎指定偏高或核心维度");
    if (s.kind === "TEACHER") {
      const names = new Set(s.factors.filter(f => f.score !== null).map(f => f.name));
      if (s.patternOptions.some(p => p.factorNames.some(n => !names.has(n)))) issue("组合引用无效因子");
      if (!INTERVIEW_STAGES.every(k => s.questionOptions.some(q => q.focus === k))) issue("缺少初访阶段");
      if (s.factors.some(f => f.focus && !f.key)) issue("教师端焦点维度缺少 factorKey");
    }
  });

export type DeepEngineFacts = z.infer<typeof DeepEngineFactsSchema>;
export type DeepPersonalFacts = Extract<DeepEngineFacts, { kind: "PERSONAL" }>;
export type DeepTeacherFacts = Extract<DeepEngineFacts, { kind: "TEACHER" }>;
export type DeepEngineInput = z.input<typeof DeepEngineFactsSchema> | { crisisFlag: true };
