import { getScaleDefinition, type EngineEvaluation, type RiskLevel } from "@/engine";
import { mapRiskLevelToBadge } from "@/components/clinical/RiskAndValidityBadges";
import { getSubscaleRange } from "@/lib/scale-metrics";
import {
  DeepEngineFactsSchema,
  INTERVIEW_STAGES,
  type DeepEngineInput,
} from "./deep-report-schema";
import { isTrustedScaleItemText } from "./deep-prompts";
import { filterSafety } from "./safety-filter";
import {
  HELP_SEEKING_BY_RISK,
  SCALE_REPORT_TEMPLATES,
  STANDARD_LIMITATIONS,
  buildValidityInterpretation,
} from "./templates";

/**
 * V1.5 深度报告适配器（Task 5E 教师端全景升级 + Task 5C-R1 安全加固版）：
 * - 纯确定性逻辑，不调用任何 LLM；危机与不完整答卷优先拦截。
 * - 高风险求助/转介候选池服务端锁死同等及时性，严禁混入“观察两周”等低紧迫条目（P0-3 / R6）。
 * - 教师端无高分项切中性核实问题；因子无偏高或无分差时不输出相对偏高假设（P1-1 / R7 / R8）。
 * - 高分证据严格沿用引擎按计分方向（困扰强度）的排序，并保留反向计分标记（P1-2 / R9）。
 * - 保护性资源严格区分 OBSERVED（仅正向/适应性/人格量表实测证据）与 CONDITIONAL_CUE（P1-3）。
 * - 教师视角严格只认显式 consentShareToTeacher === true（P1-4）。
 */
export const DEEP_PROMPT_VERSION = "v5-deep-report-1.5";
export const LEGACY_DEEP_PROMPT_VERSIONS: ReadonlySet<string> = new Set([
  "v4-deep-report-1.5",
]);

export type DeepAudience = "PERSONAL" | "TEACHER";

/** 因子说明（4–140 字），按 `量表代码:因子键` 索引。全部为中性、非诊断表述。 */
export const FACTOR_MEASURE_DESCRIPTIONS: Readonly<Record<string, string>> = {
  "DASS-21:depression": "反映近一周情绪低落、兴趣减退、对未来缺乏期待等体验的程度。",
  "DASS-21:anxiety": "反映近一周紧张不安、心慌、担心失控等身体与情绪警觉体验的程度。",
  "DASS-21:stress": "反映近一周难以放松、容易烦躁、总觉得被事情压着的紧绷体验的程度。",

  "SCL-90:somatization": "反映头痛、胸闷、乏力、身体酸痛等躯体不适感受的困扰程度。",
  "SCL-90:obsessive": "反映反复思虑、难以放下、做事必须反复确认等重复性想法与行为的困扰程度。",
  "SCL-90:interpersonal": "反映人际交往中敏感、自卑、担心被评价或不被理解的体验程度。",
  "SCL-90:depression": "反映情绪低落、兴趣下降、动力不足及对前景悲观等体验的程度。",
  "SCL-90:anxiety": "反映紧张、烦躁、心神不宁、容易惊慌等焦虑相关体验的程度。",
  "SCL-90:hostility": "反映容易生气、烦躁、想发脾气或与人争执等敌对情绪体验的程度。",
  "SCL-90:phobic": "反映对特定场所、人群或情境感到害怕并想要回避的体验程度。",
  "SCL-90:paranoid": "反映对他人意图格外警惕、觉得被针对或不被信任的体验程度。",
  "SCL-90:psychoticism": "反映感到与现实或他人疏离、有不寻常感受或想法等体验的程度，仅作自评线索。",
  "SCL-90:other": "反映睡眠不稳、早醒、胃口变化等睡眠与饮食方面的困扰程度。",

  "IPIP-50:openness": "描述对新想法、新体验与审美的好奇和接纳倾向，属于风格偏好差异。",
  "IPIP-50:conscientiousness": "描述做事是否有条理、守计划、自我约束与持之以恒的倾向，属于风格偏好差异。",
  "IPIP-50:extraversion": "描述在社交互动中获得能量、表达活跃与主动交往的倾向，属于风格偏好差异。",
  "IPIP-50:agreeableness": "描述对他人的体谅、合作与信任倾向，属于风格偏好差异。",
  "IPIP-50:neuroticism": "描述情绪反应的敏感度与波动倾向，只是一种稳定的风格差异，并不等同于心理问题。",

  "CBI:personalBurnout": "反映整体上身心疲惫、精力耗竭的程度，不局限于学习或工作场景。",
  "CBI:workBurnout": "反映学业或工作任务带来的疲惫、挫败与耗竭的程度。",
  "CBI:interpersonalBurnout": "反映持续应对他人需求与人际互动时的疲惫与消耗程度。",

  "MSPSS:significantOther": "反映感到有特别重要的人在身边给予关心和支持的程度。",
  "MSPSS:family": "反映感到能从家人那里获得帮助、安慰和理解的程度。",
  "MSPSS:friends": "反映感到能从朋友那里获得倾听与帮助的程度。",

  "PCL-5:clusterB": "反映与压力经历相关的闯入式回想、噩梦及被触发后强烈反应的程度。",
  "PCL-5:clusterC": "反映刻意回避相关记忆、想法、场合或人物的程度。",
  "PCL-5:clusterD": "反映对自己和世界的负面看法、持续消极情绪及兴趣疏离感的程度。",
  "PCL-5:clusterE": "反映易怒、过度警觉、易受惊、难以集中与睡眠不稳等唤起反应的程度。",

  "WHO-5:who5Percentage": "以百分制反映近两周积极情绪、精力与生活兴趣的整体状态，数值越高状态越好。",

  "AUDIT:consumption": "反映饮酒的频率与单次饮用量。",
  "AUDIT:dependence": "反映饮酒时是否出现难以控制、优先于其他事务等依赖线索。",
  "AUDIT:harm": "反映饮酒带来的内疚、记忆缺失、受伤及他人担忧等影响。",

  "SPIN:fear": "反映在社交与被评价情境中的紧张恐惧程度。",
  "SPIN:avoidance": "反映为避免尴尬或被评价而回避社交活动的倾向。",
  "SPIN:physiological": "反映社交时脸红、出汗、心悸、发抖等身体反应的困扰程度。",

  "ERQ:reappraisal": "反映通过转换看待事情的角度来调节情绪的习惯，数值越高越常使用。",
  "ERQ:suppression": "反映把情绪压在心里、不让别人看出来的习惯，数值越高越常使用。",

  "ECR-12:attachmentAnxiety": "反映在亲密关系中担心被忽视、被抛下或需要反复确认对方在意的程度。",
  "ECR-12:attachmentAvoidance": "反映在亲密关系中倾向保持距离、不愿依赖或袒露脆弱的程度。",

  "OCI-R:washing": "反映对污染的担忧及反复清洗的程度。",
  "OCI-R:obsessing": "反映难以摆脱、反复闯入脑海的想法所带来的困扰程度。",
  "OCI-R:hoarding": "反映难以丢弃物品并不断积攒物品的程度。",
  "OCI-R:ordering": "反映对物品摆放必须整齐、对称或按固定顺序的需求程度。",
  "OCI-R:checking": "反映对门窗、电器等反复检查确认的程度。",
  "OCI-R:neutralizing": "反映通过计数、默念或特定动作来抵消不安想法的程度。",

  "MDQ:coreSymptoms": "反映既往是否出现过精力异常旺盛、睡眠需求减少、思维奔涌等情绪高涨相关体验的项目数量。",
  "MDQ:impairment": "反映这些体验对学习、工作、人际和日常生活带来影响的程度。",
};

const RISK_PRIORITY: Readonly<Record<RiskLevel, number>> = {
  NONE: 0,
  LOW: 1,
  MEDIUM: 2,
  HIGH: 3,
  CRITICAL: 4,
};

interface FactorDraft {
  key: string;
  name: string;
  score: number;
  min: number;
  max: number;
  position: string;
  riskLevel: RiskLevel;
}

function normalized(f: FactorDraft): number {
  return (f.score - f.min) / (f.max - f.min);
}

/** 按优先度排序：人格量表看偏离中位的程度；其余先看风险档，再看量程内位置。 */
function rankFactors(code: string, factors: readonly FactorDraft[]): FactorDraft[] {
  const list = [...factors];
  if (code === "IPIP-50") {
    return list.sort((a, b) => Math.abs(b.score - 3) - Math.abs(a.score - 3));
  }
  return list.sort((a, b) => {
    const d = RISK_PRIORITY[b.riskLevel] - RISK_PRIORITY[a.riskLevel];
    return d !== 0 ? d : normalized(b) - normalized(a);
  });
}

/**
 * 为教师端筛选重点关注因子（严守 R8）：
 * - 全零或各维度均在正常基线且无明显分化时返回空集合，绝不强行构造偏高解释。
 */
function selectTeacherFocusNames(
  code: string,
  ranked: readonly FactorDraft[]
): Set<string> {
  if (ranked.length === 0) return new Set();
  if (code === "IPIP-50") {
    const salient = ranked.filter((f) => Math.abs(f.score - 3) >= 0.51);
    return new Set(salient.slice(0, 2).map((f) => f.name));
  }
  if (code === "MSPSS") {
    const scores = ranked.map((f) => f.score);
    const spread = Math.max(...scores) - Math.min(...scores);
    const weak = ranked.filter((f) => f.riskLevel !== "NONE");
    if (weak.length > 0) return new Set(weak.slice(0, 2).map((f) => f.name));
    if (spread >= 1.0) {
      const sorted = [...ranked].sort((a, b) => a.score - b.score);
      return new Set([sorted[0]!.name, sorted[sorted.length - 1]!.name]);
    }
    return new Set();
  }
  if (code === "WHO-5") {
    const elevated = ranked.filter((f) => f.riskLevel !== "NONE");
    return new Set(elevated.slice(0, 1).map((f) => f.name));
  }
  const elevated = ranked.filter((f) => f.riskLevel !== "NONE");
  return new Set(elevated.slice(0, 2).map((f) => f.name));
}

function describeFactor(code: string, f: FactorDraft): string {
  return (
    FACTOR_MEASURE_DESCRIPTIONS[`${code}:${f.key}`] ??
    `${f.name}维度的本次作答水平，仅作自我观察参考。`
  );
}

const RETEST_DEFAULT =
  "建议在近期生活状态出现明显变化，或持续留意情绪与作息两周以上之后，用同一份量表再测一次并与本次对照；期间困扰加重时随时可以联系心理咨询师或医院心理科，不必等到复测。";
const RETEST_HIGH_RISK =
  "鉴于本次评估负荷较高，建议尽快联系负责心理咨询师、重要支持亲友或医院精神心理科开展面对面专业评估，不必等待复测；在获得专业支持后可按专业人员建议再行复测对照。";
const RETEST_TRAIT =
  "这类风格倾向相对稳定，不必频繁重复测试；如经历重要的生活阶段或关系变化，可在较长间隔后再做一次对照。";

function limitationsAndRetest(
  code: string,
  risk: RiskLevel
): { limitations: string; retest: string } {
  if (code === "IPIP-50") {
    return {
      limitations: `${STANDARD_LIMITATIONS}大五人格结果描述的是稳定的行为偏好，不属于临床评估，也没有好坏优劣之分。`,
      retest: RETEST_TRAIT,
    };
  }
  if (risk === "HIGH" || risk === "CRITICAL") {
    return { limitations: STANDARD_LIMITATIONS, retest: RETEST_HIGH_RISK };
  }
  if (code === "ERQ" || code === "ECR-12") {
    return { limitations: STANDARD_LIMITATIONS, retest: RETEST_TRAIT };
  }
  return { limitations: STANDARD_LIMITATIONS, retest: RETEST_DEFAULT };
}

interface ActionDraft {
  action: string;
  evidenceRef: string;
}

/**
 * P0-3（R6）：按风险档由服务端严格锁死 whenToSeekHelp 候选池时效。
 * HIGH / CRITICAL 严禁出现“持续两周再观察”类低紧迫通用条目，确保远端模型无法降级求助时效。
 */
function buildWhenToSeekHelpPool(risk: RiskLevel, isNonClinical: boolean): ActionDraft[] {
  if (isNonClinical) {
    return [
      {
        action:
          "人格偏好本身不属于临床问题；若近期在工作、人际或情绪上感到持续困扰，随时可以与心理咨询师进一步交流。",
        evidenceRef: "BigFive-NonClinicalHelpSeeking",
      },
      {
        action:
          "当遇到阶段性压力或角色转换、希望更深入探索自我风格与应对方式时，可预约专业心理咨询开展个人成长向讨论。",
        evidenceRef: "Clinical-GrowthSupport",
      },
    ];
  }

  if (risk === "HIGH" || risk === "CRITICAL") {
    return [
      { action: HELP_SEEKING_BY_RISK[risk], evidenceRef: "WHO-mhGAP-UrgentHelpSeeking" },
      {
        action:
          "鉴于本次评估负荷较高，建议尽快与心理咨询师或医院精神心理科安排面对面专业评估，切勿拖延等待；如感紧急请及时拨打 120 或 12356 心理援助热线。",
        evidenceRef: "NICE-UrgentEscalation",
      },
    ];
  }

  if (risk === "MEDIUM") {
    return [
      { action: HELP_SEEKING_BY_RISK.MEDIUM, evidenceRef: "WHO-mhGAP-PromptHelpSeeking" },
      {
        action:
          "建议近期主动与心理咨询师或医院心理科开展面对面交流，结合当前工作生活、睡眠和人际状况评估是否需要进一步支持。",
        evidenceRef: "NICE-PromptConsultation",
      },
    ];
  }

  return [
    { action: HELP_SEEKING_BY_RISK[risk], evidenceRef: "WHO-mhGAP-HelpSeeking" },
    {
      action:
        "如果这些困扰持续两周以上，或开始明显影响睡眠、日常工作生活和人际，建议预约心理咨询师或医院心理科做一次面对面评估。",
      evidenceRef: "NICE-StepwiseCare",
    },
  ];
}

function personalPools(evaluation: EngineEvaluation) {
  const risk = evaluation.riskLevel;
  const scale = getScaleDefinition(evaluation.scaleCode);
  const advice = SCALE_REPORT_TEMPLATES[evaluation.scaleCode].adviceOptionsByRisk[risk];

  const seen = new Set<string>();
  const take = (xs: readonly ActionDraft[]): ActionDraft[] =>
    xs.filter((x) => {
      const key = x.action.normalize("NFKC").trim();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

  const today10Min = take([
    ...(advice[0] ? [advice[0]] : []),
    {
      action:
        "先花十分钟把此刻最明显的身体感受和情绪各写下一两个词，只记录不评判，帮助自己看清当下的状态。",
      evidenceRef: "Self-Monitoring-Basics",
    },
    {
      action:
        "起身离开屏幕，用十分钟慢走或拉伸，让呼吸放慢，再决定接下来先做哪一件小事。",
      evidenceRef: "Behavioral-Activation-Basics",
    },
  ]);
  const twoWeekHabits = take([
    ...advice.slice(1, 3),
    {
      action:
        "未来两周固定一个睡前放松时段，例如洗漱后做几分钟缓慢呼吸，并每天简单记录入睡和起床时间。",
      evidenceRef: "Sleep-Hygiene-Basics",
    },
    {
      action:
        "每周挑选两个固定时段做自己喜欢且容易开始的活动，并在日记里留下一句当时的感受。",
      evidenceRef: "Behavioral-Activation-Scheduling",
    },
  ]);
  const whenToSeekHelp = take(
    buildWhenToSeekHelpPool(risk, scale.isNonClinical === true)
  );
  return { today10Min, twoWeekHabits, whenToSeekHelp };
}

/**
 * P1-3：严格区分真实正向资源证据与条件性资源提示。
 * 仅正向/保护性量表经引擎确认的 protectiveFactors 才表述为已有优势资源；
 * 症状量表无直接支持证据时，只提供条件式、需本人自行核实的资源提示。
 */
function strengthOptions(evaluation: EngineEvaluation): string[] {
  const fromPositiveEvidence = evaluation.protectiveFactors.map(
    (f) => `在「${f}」维度上，本次正向评估呈现出相对稳固、值得继续保持的资源。`
  );
  const conditionalPrompts = [
    "如果身边有愿意倾听的家人、伴侣或挚友，把近期的真实感受讲给信任的人听，可以作为日常可核实的人际支持渠道。",
    "能够认真完成这份自评并停下来梳理状态，说明具备自我觉察的意愿，可作为后续调整节奏的起点。",
    "如果日常中存在相对规律的作息或能让你略感放松的小活动，可在需要时借助它们帮助稳住生活节律。",
    "专业心理咨询机构或医院心理科等正规支持渠道都可以按需主动了解和预约。",
  ];
  return [...fromPositiveEvidence, ...conditionalPrompts];
}

/**
 * 教师端保护性资源候选池（严守 P1-3）：
 * - 仅正向/适应性/人格量表且引擎有实测 protectiveFactors 时才输出 sourceType: "OBSERVED"。
 * - 纯症状量表仅允许输出 sourceType: "CONDITIONAL_CUE" 条件性探索线索。
 */
function teacherProtectiveResourceOptions(
  evaluation: EngineEvaluation
): Array<{ sourceType: "OBSERVED" | "CONDITIONAL_CUE"; text: string }> {
  const observed = evaluation.protectiveFactors.map((f) => ({
    sourceType: "OBSERVED" as const,
    text: `本次量表实测显示「${f}」维度的正向基础相对稳固，初访时可了解该优势如何在压力情境中发挥缓冲作用。`,
  }));
  const conditional: Array<{ sourceType: "CONDITIONAL_CUE"; text: string }> = [
    {
      sourceType: "CONDITIONAL_CUE",
      text: "学生已同意共享本次结果，初访时请确认是否愿意沟通及偏好的沟通方式。",
    },
    {
      sourceType: "CONDITIONAL_CUE",
      text: "初访可核实学生日常是否拥有稳定的挚友、社团或兴趣活动，作为后续校园支持的潜在支点。",
    },
    {
      sourceType: "CONDITIONAL_CUE",
      text: "初访可了解家庭内部沟通氛围及可信赖的成年支持者，确认必要时能否形成温和的家校协同。",
    },
  ];
  return [...observed, ...conditional];
}

interface TeacherQuestionOption {
  focus: (typeof INTERVIEW_STAGES)[number];
  question: string;
  purpose: string;
  watchFor: string;
}

const STAGE_QUESTIONS_WITH_HIGH: Readonly<
  Record<(typeof INTERVIEW_STAGES)[number], readonly Omit<TeacherQuestionOption, "focus">[]>
> = {
  建立关系: [
    {
      question: "最近一段时间在学习和生活上感觉怎么样，有没有什么想先聊一聊的事情？",
      purpose: "以开放话题降低防御，建立尊重隐私的初访氛围。",
      watchFor: "留意神态语气与主动表达意愿，避免开场直接追问量表。",
    },
    {
      question: "今天想重点谈哪些方面，又有哪些话题暂时不想展开？",
      purpose: "把对话节奏与边界交给学生，增强面谈安全感。",
      watchFor: "观察主动回避的主题与紧绷点，留出温和沟通缓冲。",
    },
  ],
  澄清高分项: [
    {
      question: "在这份问卷里作答负担相对突出的几道题上，当时脑海里对应的是哪些具体情境？",
      purpose: "将抽象选项还原为具体触发事件与近期持续时段。",
      watchFor: "区分偶发应激与持续困扰，留意潜在安全或人际隐患。",
    },
    {
      question: "这些比较突出的感受大概从什么时候开始变得明显，最近有没有出现变化？",
      purpose: "梳理核心困扰的时间线与近期加重或缓解规律。",
      watchFor: "关注困扰是否持续加重，以及学生对现状的主观归因。",
    },
  ],
  评估社会功能: [
    {
      question: "这些感受对上课、作业、睡眠和日常作息有没有带来影响，具体表现在哪里？",
      purpose: "核实情绪或行为体验对学业、睡眠与作息的实际影响。",
      watchFor: "重点留意缺课、效率滑坡、持续失眠或精力枯竭信号。",
    },
    {
      question: "和同学、朋友或家人的相处最近有没有出现变化？",
      purpose: "评估同伴互动、宿舍关系与家庭沟通是否退缩或紧张。",
      watchFor: "关注明显孤立、回避集体活动或近期频繁人际摩擦。",
    },
  ],
  确认支持系统: [
    {
      question: "遇到难受的时候，身边有哪些人或做法可以让人感觉好一些？",
      purpose: "盘点学生现有应对方式与身边可触达的支持资源。",
      watchFor: "核实应对方式是否安全有效，识别孤立无援风险。",
    },
    {
      question: "如果需要进一步的支持，更愿意和谁一起商量下一步怎么做？",
      purpose: "确认偏好的求助渠道与家校协同意愿，商定后续安排。",
      watchFor: "观察对心理中心预约、家校沟通或专业评估的顾虑。",
    },
  ],
};

/** P1-1（R7）：无高分原题时第 2 阶段使用中性核实问题，严禁预设存在高分项 */
const NEUTRAL_STAGE2_QUESTIONS: readonly Omit<TeacherQuestionOption, "focus">[] = [
  {
    question: "这份自评里目前没有单题负担突出的项目，最近整体心情、精力和作息节奏你觉得怎么样？",
    purpose: "无突出单题时保持中性核实，不预设存在隐性困扰。",
    watchFor: "核对口头反馈与平稳作答是否一致，留意轻描淡写倾向。",
  },
  {
    question: "在填写这份量表时，有没有哪方面虽然本次没有明显困扰，但近期还是想顺带聊一聊的？",
    purpose: "开放了解量表外近期的学业压力、适应或人际需求。",
    watchFor: "关注轻松氛围下自然流露的生活调整与支持意愿。",
  },
];

function teacherQuestionOptions(
  code: EngineEvaluation["scaleCode"],
  hasHighItems: boolean
): TeacherQuestionOption[] {
  const out: TeacherQuestionOption[] = [];
  for (const stage of INTERVIEW_STAGES) {
    const pool =
      stage === "澄清高分项" && !hasHighItems
        ? NEUTRAL_STAGE2_QUESTIONS
        : STAGE_QUESTIONS_WITH_HIGH[stage];
    for (const item of pool) {
      out.push({ focus: stage, ...item });
    }
  }
  // 仅在存在高分条目时补充量表专属澄清问题，避免空高分列表时预设症状存在
  if (hasHighItems) {
    for (const q of SCALE_REPORT_TEMPLATES[code].questionOptions.slice(0, 3)) {
      const chars = Array.from(q.question.replace(/\s/gu, "")).length;
      if (/[？?]$/u.test(q.question) && chars >= 5 && chars <= 180) {
        out.push({
          focus: "澄清高分项",
          question: q.question,
          purpose: "结合该量表核心关注点，核实突出体验背后的具体生活触发情境。",
          watchFor: "留意事件持续时间、情绪强度及学生面对该情境时的惯常反应。",
        });
      }
    }
  }
  return out;
}

/**
 * 教师端分级处置与跟进候选池（严守 R6 高风险时效锁死）：
 * - HIGH / CRITICAL 严禁出现任何“持续两周/再观察/先观察”低紧迫文案。
 */
function buildTeacherFollowUpOptions(evaluation: EngineEvaluation): {
  immediateActions: string[];
  campusSupport: string[];
  referralTriggers: string[];
} {
  const scale = getScaleDefinition(evaluation.scaleCode);
  const risk = evaluation.riskLevel;

  if (scale.isNonClinical) {
    return {
      immediateActions: [
        "向学生温和说明大五人格属于非临床风格偏好描述，没有优劣对错，避免自我贴标签。",
        "结合学生近期的学业目标或人际课题，讨论如何发挥优势偏好并补足弹性空间。",
      ],
      campusSupport: [
        "可在生涯规划、团队协作或时间管理指导中参考其偏好节奏，提供匹配的支持方式。",
        "尊重学生隐私，仅在学生本人需要成长向沟通时预约学校心理中心交流。",
      ],
      referralTriggers: [
        "人格风格结果本身不构成专业转介指征，仅当学生同时自述明显情绪或适应困扰时按需安排心理支持。",
      ],
    };
  }

  if (risk === "HIGH" || risk === "CRITICAL") {
    return {
      immediateActions: [
        "优先尽快安排一对一安全与状态面谈，核实困扰强度与功能影响。",
        "按分级流程及时与监护人温和沟通，确保校内外有专人持续跟进。",
        "记录初访核实情况并缩短回访间隔，直至状态明确回落。",
      ],
      campusSupport: [
        "在保护隐私前提下，协同班主任关注日常出勤、课堂与夜间作息变化。",
        "阶段性协调学业节奏，减少公开点名等额外压力刺激。",
        "告知心理中心即时预约方式及 12356 心理援助热线等应急渠道。",
      ],
      referralTriggers: [
        "本次负荷较高，须尽快建议监护人陪同赴医院精神心理科面对面评估，切勿拖延。",
        "若初访发现自伤风险、持续严重失眠或基本功能受阻，立即启动紧急转介并视情拨打 120 或 12356。",
      ],
    };
  }

  if (risk === "MEDIUM") {
    return {
      immediateActions: [
        "近期主动邀约一对一面谈，结合突出线索核实压力源与持续时长。",
        "与学生商定近期可落地的作息减压安排，并明确下次随访时间。",
      ],
      campusSupport: [
        "不泄露量表细节，提醒班主任温和留意出勤、专注与同伴互动变化。",
        "开放学校心理中心预约与团体减压资源，鼓励压力增大时主动求助。",
      ],
      referralTriggers: [
        "若初访核实困扰明显影响学习、睡眠或人际，应尽快沟通监护人安排医院心理科评估。",
        "若随访期间情绪低落、回避或躯体不适持续加重，及时升级至专业医疗评估。",
      ],
    };
  }

  return {
    immediateActions: [
      "当前整体提示相对平稳，常规关注中保持温和沟通，有疑点则核实作答状态。",
      "若学生主动反馈近期压力或适应困惑，及时提供倾听与校园资源指引。",
    ],
    campusSupport: [
      "依托日常心理健康活动与作息引导，持续维护友好包容的校园氛围。",
      "确保学生知晓心理中心常态化预约入口，需要时能顺畅获得支持。",
    ],
    referralTriggers: [
      "后续若发现困扰持续加重并影响基本作息与学业，及时评估转介医院心理科。",
      "若面谈中出现新的安全隐患或强烈无助感，立即按学校预案启动专业评估。",
    ],
  };
}

function buildTeacherLimitationsAndRetest(evaluation: EngineEvaluation) {
  const code = evaluation.scaleCode;
  const risk = evaluation.riskLevel;
  const retestWindow =
    code === "IPIP-50" || code === "ERQ" || code === "ECR-12"
      ? "此类风格倾向相对稳定，无需频繁复测，可在重要阶段变化后再行对照。"
      : risk === "HIGH" || risk === "CRITICAL"
        ? "本次负荷较高，须优先联系心理老师、监护人或医院心理科面谈评估，不必等待复测。"
        : "生活或情绪明显变化后可用同量表复测对照，期间困扰加重时随时跟进，不必等待复测。";
  return {
    retestWindow,
    validityNote: buildValidityInterpretation(evaluation),
    nonDiagnosticNote:
      "本工具为标准化自评辅助参考，仅供心理老师初访研判，不构成医疗诊断或学业评定依据。",
  };
}

/**
 * P1-1（R8）：多因子组合假设生成规则
 * - 各维度均未超过正常基线且无明显分差（如 DASS-21 全 0）时返回空数组，严禁暗示“相对偏高/相对更突出”。
 * - 人格偏好（IPIP-50）与正向资源（MSPSS）使用各自专属非临床/资源文案。
 */
function patternOptions(code: string, ranked: readonly FactorDraft[]) {
  if (ranked.length < 2) return [];
  const quote = (xs: readonly FactorDraft[]) =>
    xs.map((x) => `「${x.name}」`).join("、");

  const scores = ranked.map((f) => f.score);
  const maxScore = Math.max(...scores);
  const minScore = Math.min(...scores);
  const spread = maxScore - minScore;

  if (code === "IPIP-50") {
    // 若五个维度完全同分或几乎持平且均在中间倾向区间，不强行构造分化假设
    const anySalient = ranked.some((f) => Math.abs(f.score - 3) >= 0.51);
    if (spread <= 0 || (!anySalient && spread < 0.5)) return [];
    const top2 = ranked.slice(0, 2);
    return [
      {
        factorNames: top2.map((x) => x.name),
        prompt: `在非临床性格倾向分布上，${quote(top2)}呈现较为鲜明的风格偏好，初访中可了解这两种偏好在学习协作与自我调节中的实际作用。`,
      },
    ];
  }

  if (code === "MSPSS") {
    const lowSupportFactors = ranked.filter(
      (f) => f.riskLevel === "MEDIUM" || f.riskLevel === "HIGH" || f.riskLevel === "CRITICAL"
    );
    const anyLowSupport = lowSupportFactors.length > 0;
    const anyWeak = ranked.some((f) => f.riskLevel !== "NONE");
    // B03：先判分差 maxScore - minScore > 0；各维度同分（含全 2、全中等非零同分）严禁输出“存在差距”
    if (spread <= 0) {
      if (!anyLowSupport) return [];
      return [
        {
          factorNames: ranked.map((x) => x.name),
          prompt: `在领悟社会支持来源中，${quote(ranked)}目前处于同一偏低水平，未见渠道分化，初访可全面核实学生日常支持需求与可建立的陪伴渠道。`,
        },
      ];
    }
    if (!anyWeak && spread < 1.0) return [];
    if (spread < 0.5) {
      if (!anyLowSupport) return [];
      const target = lowSupportFactors.length >= 2 ? lowSupportFactors : ranked;
      return [
        {
          factorNames: target.map((x) => x.name),
          prompt: `在领悟社会支持来源中，${quote(target)}整体感受相近且支持力度偏弱，初访可综合了解学生日常最容易触达的关系渠道。`,
        },
      ];
    }
    const lowestGroup = ranked.filter((f) => f.score === minScore);
    const highestGroup = ranked.filter((f) => f.score === maxScore);
    const combined = [...lowestGroup, ...highestGroup];
    return [
      {
        factorNames: combined.map((x) => x.name),
        prompt: `在领悟社会支持来源中，${quote(lowestGroup)}与${quote(highestGroup)}存在差距，初访可核实学生最容易获得稳定支持的关系渠道。`,
      },
    ];
  }

  // 临床/困扰/调节/依恋多维量表：必须至少有一个维度高于正常基线（riskLevel !== "NONE"）
  const elevated = ranked.filter((f) => f.riskLevel !== "NONE");
  if (elevated.length === 0) {
    return [];
  }

  const out: { factorNames: string[]; prompt: string }[] = [];
  if (elevated.length >= 2) {
    const top2 = elevated.slice(0, 2);
    out.push({
      factorNames: top2.map((x) => x.name),
      prompt: `${quote(top2)}两项均达到关注区间，可在初访中核实这两类体验是否常在同一时期出现并相互牵动，仅作待核实假设。`,
    });
  }
  if (elevated.length >= 3) {
    const top3 = elevated.slice(0, 3);
    out.push({
      factorNames: top3.map((x) => x.name),
      prompt: `可结合${quote(top3)}整体了解近期困扰是否集中在这几个方面，并优先询问学生当下最希望缓解的部分。`,
    });
  }
  const hi = elevated[0]!;
  const lo = ranked[ranked.length - 1]!;
  if (spread > 0 && hi.name !== lo.name && hi.score > lo.score && lo.riskLevel === "NONE") {
    out.push({
      factorNames: [hi.name, lo.name],
      prompt: `「${hi.name}」达到关注水平而「${lo.name}」仍在正常区间，初访可对比两类情境的差异以定位主要压力源。`,
    });
  }
  return out;
}

function collectNonItemStrings(
  x: unknown,
  out: string[],
  trustedItemTexts: ReadonlySet<string>,
  parentKey?: string
): void {
  if (typeof x === "string") {
    if (parentKey === "itemText" && trustedItemTexts.has(x)) return;
    out.push(x);
  } else if (Array.isArray(x)) {
    for (const v of x) collectNonItemStrings(v, out, trustedItemTexts, parentKey);
  } else if (x !== null && typeof x === "object") {
    for (const [k, v] of Object.entries(x)) {
      collectNonItemStrings(v, out, trustedItemTexts, k);
    }
  }
}

/**
 * 将引擎 1.5.0 的评估结果适配为深度报告事实包。
 * - 危机：返回 { crisisFlag: true }，调用方必须走危机硬拦截。
 * - 不完整且非危机：抛出 INCOMPLETE_ANSWERS_NO_DEEP_REPORT，严禁产出常规事实包。
 * - 教师视角严格只认显式 consentShareToTeacher === true（P1-4），缺省或 false 一律抛出 TEACHER_CONSENT_REQUIRED。
 */
export function adaptEvaluationToDeepFacts(
  evaluation: EngineEvaluation,
  audience: DeepAudience,
  options?: { consentShareToTeacher?: boolean }
): DeepEngineInput {
  if (evaluation.crisisFlag === true) return { crisisFlag: true };
  if (evaluation.validityFlags.includes("INCOMPLETE")) {
    throw new Error("INCOMPLETE_ANSWERS_NO_DEEP_REPORT");
  }
  if (audience === "TEACHER" && options?.consentShareToTeacher !== true) {
    throw new Error("TEACHER_CONSENT_REQUIRED");
  }

  const code = evaluation.scaleCode;
  const scale = getScaleDefinition(code);
  const hasTotal = evaluation.totalScore !== null;

  const drafts: FactorDraft[] = evaluation.subScores.map((sub) => {
    const range = getSubscaleRange(sub.key, code);
    return {
      key: sub.key,
      name: sub.name,
      score: sub.score,
      min: range.min,
      max: range.max,
      position: sub.label,
      riskLevel: sub.riskLevel,
    };
  });
  const ranked = rankFactors(code, drafts);
  const focusNames =
    audience === "PERSONAL"
      ? new Set(ranked.slice(0, 2).map((f) => f.name))
      : selectTeacherFocusNames(code, ranked);

  const factors = drafts.map((f) => {
    const focus = focusNames.has(f.name);
    const whatItMeasures = describeFactor(code, f);
    return {
      key: f.key,
      name: f.name,
      score: f.score,
      min: f.min,
      max: f.max,
      position: f.position,
      focus,
      ...(focus || audience === "TEACHER" ? { whatItMeasures } : {}),
    };
  });

  // P1-2（R9）：严格沿用引擎按计分方向（困扰强度）的排序，严禁按原始选项分重排挤出反向题证据
  const topHighItems = evaluation.topHighItems.map((x) => ({
    itemId: String(x.itemId),
    itemText: x.prompt,
    score: x.rawScore,
    ...(x.reverse === true ? { reverse: true } : {}),
    ...(x.scoredScore !== undefined ? { scoredScore: x.scoredScore } : {}),
  }));

  const positiveItemCount = Number(evaluation.extraMetrics.positiveItemCount ?? 0);
  const positiveMeanRaw = Number(
    evaluation.extraMetrics.positiveSymptomDistressIndex ?? 0
  );
  const base = {
    crisisFlag: false as const,
    scale: code,
    totalScore: hasTotal ? evaluation.totalScore : null,
    position: hasTotal ? evaluation.severityLabel : null,
    factors,
    validityFlags: [...evaluation.validityFlags],
    topHighItems,
    ...(code === "SCL-90"
      ? {
          scl90: {
            positiveItemCount,
            positiveMean: positiveItemCount === 0 ? null : positiveMeanRaw,
          },
        }
      : {}),
  };

  let raw: unknown;
  if (audience === "PERSONAL") {
    raw = {
      ...base,
      kind: "PERSONAL",
      riskLevel: evaluation.riskLevel,
      strengthOptions: strengthOptions(evaluation),
      actionOptions: personalPools(evaluation),
      limitationsAndRetest: limitationsAndRetest(code, evaluation.riskLevel),
    };
  } else {
    const template = SCALE_REPORT_TEMPLATES[code];
    raw = {
      ...base,
      kind: "TEACHER",
      validityInterpretation: buildValidityInterpretation(evaluation),
      riskLevel: mapRiskLevelToBadge(evaluation.riskLevel),
      riskFocus: [...template.riskFocusByRisk[evaluation.riskLevel]],
      referralCriteria: [...template.referralCriteria],
      consentShareToTeacher: true,
      patternOptions: patternOptions(code, ranked),
      questionOptions: teacherQuestionOptions(code, topHighItems.length > 0),
      protectiveResourceOptions: teacherProtectiveResourceOptions(evaluation),
      teacherFollowUpOptions: buildTeacherFollowUpOptions(evaluation),
      teacherLimitationsAndRetest: buildTeacherLimitationsAndRetest(evaluation),
    };
  }

  const parsed = DeepEngineFactsSchema.parse(raw);
  // 与 trustedSource() 同口径提前自检（可信题库原题按量表+题号匹配直出，非题库文本全量过 filterSafety）
  const trustedItems = new Set<string>();
  for (const h of parsed.topHighItems) {
    if (isTrustedScaleItemText(parsed.scale, h.itemId, h.itemText)) {
      trustedItems.add(h.itemText);
    }
  }
  const strings: string[] = [];
  collectNonItemStrings(parsed, strings, trustedItems);
  for (const s of strings) {
    if (filterSafety(s).status !== "PASSED") {
      throw new Error(`DEEP_FACTS_UNSAFE:${scale.code}:${s.slice(0, 40)}`);
    }
  }
  return parsed;
}
