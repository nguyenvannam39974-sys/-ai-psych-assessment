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
 * V1.5 深度报告适配器（纯临床客观结果导向版）：
 * - 纯确定性逻辑，不调用任何 LLM；危机与不完整答卷优先拦截。
 * - 所有输出结论与候选池均面向施测专业人员阅读，彻底去除“心理老师/班主任/学生/校园”等不合适角色代词，只专注评估结果与会谈线索。
 * - 高风险求助/转介候选池服务端锁死同等紧迫性，严禁混入“观察两周”等低紧迫条目（R6）。
 * - 无高分项时第 2 阶段切中性核实问题；因子无偏高或无分差时不输出相对偏高假设（R7 / R8）。
 * - 高分证据严格沿用引擎按计分方向（困扰强度）的排序，并保留反向计分标记（R9）。
 * - 保护性资源严格区分 OBSERVED（仅正向/适应性/人格量表实测证据）与 CONDITIONAL_CUE。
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

  "CBI:personalBurnout": "反映整体上身心疲惫、精力耗竭的程度，不局限于单一场景。",
  "CBI:workBurnout": "反映日常工作或学习任务带来的疲惫、挫败与耗竭程度。",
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
  "MDQ:impairment": "反映这些体验对工作、学习、人际和日常生活带来影响的程度。",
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
 * 筛选重点关注因子（严守 R8）：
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
    `${f.name}维度的本次作答水平，仅作评估参考。`
  );
}

const RETEST_DEFAULT =
  "建议在近期生活状态出现明显变化，或持续追踪两周以上后使用同一量表复测对照；期间困扰加重时应及时介入评估或协同医院精神心理科，不必等待复测。";
const RETEST_HIGH_RISK =
  "鉴于本次评估负荷较高，需尽快开展面对面深入评估并视情及时转介医院精神心理科，不必等待复测；待状态明确趋稳后再按阶段复测对照。";
const RETEST_TRAIT =
  "该类特质与应对偏好相对稳定，无需频繁复测；如经历重要生活阶段或关系变化，可在较长间隔后再行复测对照。";

function limitationsAndRetest(
  code: string,
  risk: RiskLevel
): { limitations: string; retest: string } {
  if (code === "IPIP-50") {
    return {
      limitations: `${STANDARD_LIMITATIONS}大五人格结果描述的是相对稳定的行为偏好，不属于临床症状评估，亦无优劣之分。`,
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
 * 按风险档由服务端严格锁死 whenToSeekHelp 候选池时效（严守 R6）。
 * HIGH / CRITICAL 严禁出现“持续两周/再观察”类低紧迫条目。
 */
function buildWhenToSeekHelpPool(risk: RiskLevel, isNonClinical: boolean): ActionDraft[] {
  if (isNonClinical) {
    return [
      {
        action:
          "人格偏好本身不属于临床问题；若伴随明显情绪、睡眠或适应困扰，宜补充对应临床症状量表进一步评估。",
        evidenceRef: "BigFive-NonClinicalHelpSeeking",
      },
      {
        action:
          "遇到阶段性压力或角色转换时，可结合五维特征围绕优势发挥与能量节律展开成长向探索。",
        evidenceRef: "Clinical-GrowthSupport",
      },
    ];
  }

  if (risk === "HIGH" || risk === "CRITICAL") {
    return [
      { action: HELP_SEEKING_BY_RISK[risk], evidenceRef: "WHO-mhGAP-UrgentHelpSeeking" },
      {
        action:
          "鉴于本次评估负荷较高，需尽快安排面对面深入评估与安全核实，并及时考虑转介医院精神心理科，切勿拖延；如遇紧急状况可拨打 120 或 12356 心理援助热线。",
        evidenceRef: "NICE-UrgentEscalation",
      },
    ];
  }

  if (risk === "MEDIUM") {
    return [
      { action: HELP_SEEKING_BY_RISK.MEDIUM, evidenceRef: "WHO-mhGAP-PromptHelpSeeking" },
      {
        action:
          "宜结合近期工作学习、睡眠节律与人际功能深入核实困扰影响，并评估是否需要医院精神心理科协同排查。",
        evidenceRef: "NICE-PromptConsultation",
      },
    ];
  }

  return [
    { action: HELP_SEEKING_BY_RISK[risk], evidenceRef: "WHO-mhGAP-HelpSeeking" },
    {
      action:
        "若后续困扰持续超过两周，或开始明显影响睡眠、日常事务与人际功能，应及时升级深入评估并视情协同医院精神心理科。",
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
        "情绪觉察记录：花十分钟用一两个词分别标定当下最明显的身体感受与情绪体验，只做客观记录不加评判。",
      evidenceRef: "Self-Monitoring-Basics",
    },
    {
      action:
        "即时呼吸与活动切入：离开电子屏幕进行十分钟慢走或轻柔拉伸，放缓呼吸节奏后再推进下一项小事务。",
      evidenceRef: "Behavioral-Activation-Basics",
    },
  ]);
  const twoWeekHabits = take([
    ...advice.slice(1, 3),
    {
      action:
        "睡前节律稳固：未来两周固定睡前放松时段（如洗漱后缓慢呼吸），并简明记录入睡与起床时间。",
      evidenceRef: "Sleep-Hygiene-Basics",
    },
    {
      action:
        "正向活动排程：每周固定安排两次低门槛且易带来愉悦感的小活动，并简要记录事后的主观感受。",
      evidenceRef: "Behavioral-Activation-Scheduling",
    },
  ]);
  const whenToSeekHelp = take(
    buildWhenToSeekHelpPool(risk, scale.isNonClinical === true)
  );
  return { today10Min, twoWeekHabits, whenToSeekHelp };
}

/**
 * 严格区分真实正向资源证据与条件性资源线索（严守 P1-3）：
 * 仅正向/保护性量表经引擎确认的 protectiveFactors 才表述为实测已有优势资源。
 */
function strengthOptions(evaluation: EngineEvaluation): string[] {
  const fromPositiveEvidence = evaluation.protectiveFactors.map(
    (f) => `在「${f}」维度上，本次正向评估呈现出相对稳固、值得持续保持的保护性基础。`
  );
  const conditionalPrompts = [
    "可核实身边是否存在愿意倾听的家人、伴侣或挚友，作为日常可依托的人际支持渠道。",
    "能够完整配合完成本次标准化量表作答，反映出一定的自我觉察意愿与合作基础。",
    "可梳理日常中已有的规律作息或放松小活动，作为压力升高时稳住节律的现实支点。",
    "若出现明显医疗排查需求，医院精神心理科等正规专业资源可作为后续跨学科协同渠道。",
  ];
  return [...fromPositiveEvidence, ...conditionalPrompts];
}

/**
 * 专业版保护性资源候选池（严守 P1-3，彻底去除校园/学生词）：
 */
function teacherProtectiveResourceOptions(
  evaluation: EngineEvaluation
): Array<{ sourceType: "OBSERVED" | "CONDITIONAL_CUE"; text: string }> {
  const observed = evaluation.protectiveFactors.map((f) => ({
    sourceType: "OBSERVED" as const,
    text: `本次量表实测显示「${f}」维度的正向基础相对稳固，会谈中可进一步了解该优势如何在压力情境中发挥缓冲作用。`,
  }));
  const conditional: Array<{ sourceType: "CONDITIONAL_CUE"; text: string }> = [
    {
      sourceType: "CONDITIONAL_CUE",
      text: "已完成本次结果授权共享，会谈中可先确认当前表达意愿与偏好的沟通节奏。",
    },
    {
      sourceType: "CONDITIONAL_CUE",
      text: "待核实日常是否拥有稳定的挚友、亲密关系或兴趣活动，作为后续稳态调节的潜在支点。",
    },
    {
      sourceType: "CONDITIONAL_CUE",
      text: "待核实家庭内部沟通氛围及可信赖的现实支持联系人，确认必要时能否形成有效情感托举。",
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
      question: "最近一段时间在生活和日常事务上整体感觉怎么样，有没有什么想先聊一聊的事情？",
      purpose: "以开放话题降低防御，建立安全、尊重隐私的会谈氛围。",
      watchFor: "留意神态语气与主动表达意愿，避免开场直接机械追问量表分值。",
    },
    {
      question: "今天最想重点谈哪些方面，又有哪些话题暂时不想展开？",
      purpose: "把对话节奏与边界感交还对方，增强面谈安全感与合作度。",
      watchFor: "观察主动回避的主题与紧绷点，为敏感议题留出温和缓冲。",
    },
  ],
  澄清高分项: [
    {
      question: "在这份量表里作答负担相对突出的几道题上，当时脑海里对应的是哪些具体情境？",
      purpose: "将抽象选项还原为具体触发事件与近期持续时段。",
      watchFor: "区分偶发应激与持续困扰，留意潜在安全或关系隐患。",
    },
    {
      question: "这些比较突出的感受大概从什么时候开始变得明显，最近有没有出现变化？",
      purpose: "梳理核心困扰的时间线与近期加重或缓解规律。",
      watchFor: "关注困扰是否呈持续加重趋势，以及对现状的主观归因方式。",
    },
  ],
  评估社会功能: [
    {
      question: "这些感受对日常工作学习、睡眠节律和生活事务有没有带来影响，具体表现在哪里？",
      purpose: "核实情绪或行为体验对日常效率、睡眠与基本功能的实际影响。",
      watchFor: "重点留意明显缺勤回避、效率滑坡、持续失眠或精力枯竭信号。",
    },
    {
      question: "和身边亲友、伴侣或同事的相处最近有没有出现变化？",
      purpose: "评估日常人际互动、亲密关系与家庭沟通是否退缩或紧张。",
      watchFor: "关注明显孤立、回避社交往来或近期频繁人际摩擦。",
    },
  ],
  确认支持系统: [
    {
      question: "遇到难受的时候，身边有哪些人或做法可以让状态稍微好受一些？",
      purpose: "盘点现有应对方式与身边可触达的现实支持资源。",
      watchFor: "核实应对方式是否安全有效，识别孤立无援与高消耗风险。",
    },
    {
      question: "如果需要进一步的支持，更愿意借助哪些身边人或渠道一起商量下一步安排？",
      purpose: "确认偏好的支持渠道与协同意愿，共同商定后续跟进计划。",
      watchFor: "观察对联系重要他人或接受进一步专业医学评估的顾虑。",
    },
  ],
};

/** 无高分原题时第 2 阶段使用中性核实问题，严禁预设存在高分项（R7） */
const NEUTRAL_STAGE2_QUESTIONS: readonly Omit<TeacherQuestionOption, "focus">[] = [
  {
    question: "这份量表里目前没有单题负担突出的项目，最近整体心情、精力和作息节奏感觉怎么样？",
    purpose: "无突出单题时保持中性核实，不预设存在隐性困扰。",
    watchFor: "核对口头反馈与平稳作答是否一致，留意轻描淡写或防御倾向。",
  },
  {
    question: "在填写这份量表时，有没有哪方面虽然本次没有明显困扰，但近期还是想顺带聊一聊的？",
    purpose: "开放了解量表之外近期的现实压力、生活适应或人际需求。",
    watchFor: "关注轻松氛围下自然流露的生活调整需求与支持意愿。",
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
  if (hasHighItems) {
    for (const q of SCALE_REPORT_TEMPLATES[code].questionOptions.slice(0, 3)) {
      const chars = Array.from(q.question.replace(/\s/gu, "")).length;
      if (/[？?]$/u.test(q.question) && chars >= 5 && chars <= 180) {
        out.push({
          focus: "澄清高分项",
          question: q.question,
          purpose: "结合该量表核心关注点，核实突出体验背后的具体生活触发情境。",
          watchFor: "留意事件持续时间、情绪强度及面对该情境时的惯常反应。",
        });
      }
    }
  }
  return out;
}

/**
 * 分级临床跟进与干预方向候选池（严守 R6 高风险时效锁死，彻底去除校园/角色代词）：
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
        "明确说明大五人格属于非临床风格偏好描述，无优劣对错之分，避免自我贴标签。",
        "结合近期工作学习目标或人际课题，探讨如何发挥优势偏好并拓展应对弹性。",
      ],
      campusSupport: [
        "可在职业发展、人际协作或时间管理议题中参考其能量节律与偏好特征。",
        "若后续同时出现明显情绪或适应困扰，再按需补充对应临床症状量表评估。",
      ],
      referralTriggers: [
        "人格风格结果本身不构成医疗转介指征，仅当伴随明确情绪或安全危机时再行评估。",
      ],
    };
  }

  if (risk === "HIGH" || risk === "CRITICAL") {
    return {
      immediateActions: [
        "优先尽快开展一对一安全与状态核查，明确困扰强度、持续时长与功能受损程度。",
        "系统盘点身边可触达的紧急联系人与现实支持网络，确保高负荷阶段有稳定托举。",
        "缩短复核与随访间隔，动态追踪高分条目与睡眠情绪变化直至状态明确回落。",
      ],
      campusSupport: [
        "优先落实基础稳定化策略（规律作息、感官着陆与负荷减法），降低短期额外压力刺激。",
        "共同梳理清晰的应急安全计划，明确危机触发时的即时求助步骤与 12356 心理援助热线。",
        "围绕高分核心维度制定分阶段循证干预目标，并记录每次会谈前后主观负荷变化。",
      ],
      referralTriggers: [
        "本次负荷较高，须尽快评估转介医院精神心理科开展面对面医学评估，切勿拖延。",
        "若面谈发现自伤风险、持续严重失眠或基本社会功能受阻，立即启动紧急处置并视情拨打 120 或 12356。",
      ],
    };
  }

  if (risk === "MEDIUM") {
    return {
      immediateActions: [
        "围绕高分维度与核心原题核实近期压力源、持续时长及社会功能影响。",
        "商定阶段性可落地的作息与减压微调安排，并明确下次复测与跟进节点。",
      ],
      campusSupport: [
        "结合维度剖面选用对应循证技术（如行为激活、认知重评或放松训练）作为会谈切入点。",
        "梳理日常可借力的亲友支持与恢复性活动，逐步增强压力缓冲能力。",
      ],
      referralTriggers: [
        "若面谈核实困扰明显损害工作学习、睡眠或基本生活功能，应尽快评估医院精神心理科协同排查。",
        "若跟进期间情绪低落、回避或躯体不适持续加重，及时升级至专业医疗评估。",
      ],
    };
  }

  return {
    immediateActions: [
      "当前整体结果相对平稳，常规跟进中保持开放倾听，如有作答效度提示则结合原卷核实。",
      "若口头主诉与平稳分值存在落差，宜进一步探索量表之外的近期压力或适应课题。",
    ],
    campusSupport: [
      "巩固现有规律作息、情绪觉察与正向人际联结等保护性习惯，维持稳态基线。",
      "以本次结果作为客观基线存档，便于后续阶段性复测对照变化趋势。",
    ],
    referralTriggers: [
      "后续若发现困扰持续加重并明显影响基本作息与日常功能，及时评估转介医院精神心理科。",
      "若面谈中出现新的安全隐患或强烈无助感，立即启动安全评估与应急处置流程。",
    ],
  };
}

function buildTeacherLimitationsAndRetest(evaluation: EngineEvaluation) {
  const code = evaluation.scaleCode;
  const risk = evaluation.riskLevel;
  const retestWindow =
    code === "IPIP-50" || code === "ERQ" || code === "ECR-12"
      ? "此类特质与应对倾向相对稳定，无需频繁复测，可在重要阶段变化后再行对照。"
      : risk === "HIGH" || risk === "CRITICAL"
        ? "本次负荷较高，须优先开展面对面深入评估并视情及时转介医院精神心理科，不必等待复测。"
        : "生活或情绪明显变化后可用同量表复测对照，期间困扰加重时随时介入评估，不必等待复测。";
  return {
    retestWindow,
    validityNote: buildValidityInterpretation(evaluation),
    nonDiagnosticNote:
      "本结果基于标准化自评计分与结构化梳理生成，仅作临床会谈参考，不构成医疗诊断结论。",
  };
}

/**
 * 多因子组合假设生成规则（严守 R8，彻底去除校园/学生词）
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
    const anySalient = ranked.some((f) => Math.abs(f.score - 3) >= 0.51);
    if (spread <= 0 || (!anySalient && spread < 0.5)) return [];
    const top2 = ranked.slice(0, 2);
    return [
      {
        factorNames: top2.map((x) => x.name),
        prompt: `在非临床性格倾向分布上，${quote(top2)}呈现较为鲜明的风格偏好，会谈中可了解这两种偏好在日常协作与自我调节中的实际作用。`,
      },
    ];
  }

  if (code === "MSPSS") {
    const lowSupportFactors = ranked.filter(
      (f) => f.riskLevel === "MEDIUM" || f.riskLevel === "HIGH" || f.riskLevel === "CRITICAL"
    );
    const anyLowSupport = lowSupportFactors.length > 0;
    const anyWeak = ranked.some((f) => f.riskLevel !== "NONE");
    if (spread <= 0) {
      if (!anyLowSupport) return [];
      return [
        {
          factorNames: ranked.map((x) => x.name),
          prompt: `在领悟社会支持来源中，${quote(ranked)}目前处于同一偏低水平，未见渠道分化，会谈中可全面核实日常支持需求与可建立的陪伴渠道。`,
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
          prompt: `在领悟社会支持来源中，${quote(target)}整体感受相近且支持力度偏弱，会谈中可综合了解日常最容易触达的关系渠道。`,
        },
      ];
    }
    const lowestGroup = ranked.filter((f) => f.score === minScore);
    const highestGroup = ranked.filter((f) => f.score === maxScore);
    const combined = [...lowestGroup, ...highestGroup];
    return [
      {
        factorNames: combined.map((x) => x.name),
        prompt: `在领悟社会支持来源中，${quote(lowestGroup)}与${quote(highestGroup)}存在差距，会谈中可核实最容易获得稳定支持的关系渠道。`,
      },
    ];
  }

  const elevated = ranked.filter((f) => f.riskLevel !== "NONE");
  if (elevated.length === 0) {
    return [];
  }

  const out: { factorNames: string[]; prompt: string }[] = [];
  if (elevated.length >= 2) {
    const top2 = elevated.slice(0, 2);
    out.push({
      factorNames: top2.map((x) => x.name),
      prompt: `${quote(top2)}两项均达到关注区间，可在会谈中核实这两类体验是否常在同一时期出现并相互牵动，仅作待核实假设。`,
    });
  }
  if (elevated.length >= 3) {
    const top3 = elevated.slice(0, 3);
    out.push({
      factorNames: top3.map((x) => x.name),
      prompt: `可结合${quote(top3)}整体了解近期困扰是否集中在这几个方面，并优先明确当下最希望缓解的部分。`,
    });
  }
  const hi = elevated[0]!;
  const lo = ranked[ranked.length - 1]!;
  if (spread > 0 && hi.name !== lo.name && hi.score > lo.score && lo.riskLevel === "NONE") {
    out.push({
      factorNames: [hi.name, lo.name],
      prompt: `「${hi.name}」达到关注水平而「${lo.name}」仍在正常区间，会谈中可对比两类情境的差异以定位主要压力源。`,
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
