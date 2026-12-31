import type { EngineEvaluation, RiskLevel, ScaleCode } from "@/engine";
import type { RiskBadgeLevel } from "@/components/clinical/RiskAndValidityBadges";

export const STANDARD_LIMITATIONS =
  "本结果仅基于本次量表作答提供标准化计分与临床会谈参考，不构成医疗诊断或治疗方案。";

export const HELP_SEEKING_BY_BADGE: Readonly<Record<RiskBadgeLevel, string>> = {
  NORMAL:
    "建议纳入常规咨询会谈观察，结合来访者近期生活事件与阶段性复测评估变化趋势。",
  WATCH:
    "建议在后续会谈中结合来访者现实功能、核心高分题项与生活压力源进一步核实，并视情况安排阶段复测。",
  URGENT:
    "本次量表负荷较高，建议咨询师尽快在面谈中优先核实当前困扰程度与现实支持系统，必要时及时协同精神心理科评估。",
};

/**
 * 严格按引擎 5 档风险精确索引的临床跟进参考
 */
export const HELP_SEEKING_BY_RISK: Readonly<Record<RiskLevel, string>> = {
  NONE: "建议纳入常规咨询会谈观察，结合来访者近期生活事件与阶段性复测评估变化趋势。",
  LOW: "当前提示轻度波动或边缘困扰，建议在会谈中关注作息、压力源与持续时长，并酌情安排后续复测。",
  MEDIUM:
    "本次筛查达到重点关注区间，建议在会谈中结合具体生活情境深入核实社会功能影响，并明确阶段性工作目标。",
  HIGH: "本次量表负荷较高，建议咨询师尽快在面谈中优先核实当前困扰程度与现实支持系统，必要时及时协同精神心理科评估。",
  CRITICAL:
    "本次量表负荷显著偏高，建议咨询师尽快结合临床会谈全面核查当前状态与现实支持条件，按专业伦理与机构流程及时评估后续安排。",
};

interface AdviceCandidate {
  action: string;
  evidenceRef: string;
}

interface QuestionCandidate {
  focus: string;
  question: string;
}

/**
 * 5 档风险文案结构（NONE / LOW / MEDIUM / HIGH / CRITICAL）
 */
type FiveTierStrings = Readonly<Record<RiskLevel, readonly string[]>>;

interface ScaleTemplatePool {
  stateOptionsByRisk: FiveTierStrings;
  adviceOptionsByRisk: Readonly<Record<RiskLevel, readonly AdviceCandidate[]>>;
  questionOptions: readonly QuestionCandidate[];
  riskFocusByRisk: FiveTierStrings;
  referralCriteria: readonly string[];
}

function buildFiveTierAdvice(
  base: readonly AdviceCandidate[],
  lowExtra: AdviceCandidate,
  highExtra: AdviceCandidate
): Readonly<Record<RiskLevel, readonly AdviceCandidate[]>> {
  return {
    NONE: base,
    LOW: [lowExtra, ...base.slice(0, 2)],
    MEDIUM: [...base],
    HIGH: [highExtra, ...base.slice(0, 2)],
    CRITICAL: [highExtra, ...base.slice(0, 2)],
  };
}

export const SCALE_REPORT_TEMPLATES: Readonly<
  Record<ScaleCode, ScaleTemplatePool>
> = {
  "PHQ-9": {
    stateOptionsByRisk: {
      NONE: [
        "近两周情绪体验整体平稳，日常精力与兴趣基本保持正常节律。",
        "本次作答未显示明显的情绪低落持续累积，保持规律作息有助于维持稳定状态。",
      ],
      LOW: [
        "近两周存在轻度情绪低落、疲倦或兴趣起伏，尚未达到中度关注线，但值得留意作息与压力恢复。",
        "本次自评提示轻度情绪消耗体验，建议近期适当放慢节奏并观察未来两周的变化趋势。",
      ],
      MEDIUM: [
        "近两周情绪低落、乏力或兴趣下降的体验已达中度关注区间，值得进一步了解近期压力来源。",
        "本次自评提示情绪能量出现明显消耗，建议留出恢复空间并主动寻求身边支持。",
      ],
      HIGH: [
        "近两周情绪困扰负荷较高，可能已对日常学习、睡眠或精力产生明显影响，建议优先获得专业人员面谈支持。",
        "本次筛查显示低落与疲惫感较为集中，建议尽快联系心理老师或专业机构进一步评估。",
      ],
      CRITICAL: [
        "本次筛查情绪负荷极高，请优先保障当前安全并尽快联系专业人员获得面对面支持。",
      ],
    },
    adviceOptionsByRisk: buildFiveTierAdvice(
      [
        {
          action: "每天安排 15 至 30 分钟轻度户外步行或日光接触，维持基础作息节律。",
          evidenceRef: "NICE-NG222-BehavioralActivation",
        },
        {
          action: "将当天任务拆解为 1 至 2 个最小可执行步骤，完成后记录微小进展。",
          evidenceRef: "CBT-BA-GradedTask",
        },
        {
          action: "选择一位信任的亲友或老师，分享近期最消耗精力的一件具体事件。",
          evidenceRef: "WHO-mhGAP-SocialSupport",
        },
      ],
      {
        action: "连续 7 天记录睡眠时长与白天精力低谷时段，在轻度低落早期优先保证充足休息。",
        evidenceRef: "NICE-NG222-EarlyMonitoring",
      },
      {
        action: "本周内主动预约学校心理中心或医院心理科一次面对面沟通，不必独自扛过高压阶段。",
        evidenceRef: "WHO-mhGAP-SteppedCare",
      }
    ),
    questionOptions: [
      { focus: "情绪变化", question: "最近两周里，通常在哪些时间段或情境下感觉精力最容易下降？" },
      { focus: "作息饮食", question: "近期的入睡情况、醒来后的精力以及饮食规律有哪些变化？" },
      { focus: "学习功能", question: "目前的精力状态对日常听课、作业或人际互动带来了哪些具体不便？" },
      { focus: "支持资源", question: "在情绪低落时，平时做些什么或和谁交流会让你稍微轻松一点？" },
      { focus: "安全核查", question: "近期有没有出现过感觉难以承受、需要身边大人立刻协助的时刻？" },
    ],
    riskFocusByRisk: {
      NONE: ["情绪稳定性", "作息节律"],
      LOW: ["轻度情绪低落波动", "早期精力恢复观察"],
      MEDIUM: ["中度情绪低落持续性", "精力与睡眠波动", "学业功能影响"],
      HIGH: ["高负荷情绪困扰", "安全风险复核", "日常社会功能受损"],
      CRITICAL: ["极高风险安全拦截", "紧急面谈核查"],
    },
    referralCriteria: [
      "面谈确认低落情绪持续超过两周且明显影响出勤、睡眠或学习功能时，建议转介医院心理科评估。",
      "若复核过程中发现任何自伤意念或安全隐患，立即启动学校危机干预预案并通知监护人。",
    ],
  },
  "GAD-7": {
    stateOptionsByRisk: {
      NONE: [
        "近两周紧张与担忧体验处于较低水平，整体情绪调节能力较为平稳。",
        "本次作答未呈现持续过度担忧特征，日常放松状态总体良好。",
      ],
      LOW: [
        "近两周存在轻度紧张、挂念或偶发难以放松的体验，建议留意近期压力节点并加强日常放松练习。",
        "本次自评处于轻度焦虑波动区间，提前梳理事务优先级有助于防止紧绷感进一步累积。",
      ],
      MEDIUM: [
        "近两周紧张、难以放松或反复担忧的频率达到中度关注区间，建议梳理主要压力触发点。",
        "本次自评提示神经紧绷感较明显，适当降低信息过载与节奏压力有助于缓冲。",
      ],
      HIGH: [
        "近两周焦虑体验较为频繁且集中，可能已影响专注力与休息质量，建议尽快寻求专业支持。",
        "本次筛查显示高度紧张与担忧负荷，建议优先安排面对面心理沟通。",
      ],
      CRITICAL: [
        "本次筛查焦虑负荷极高，建议尽快联系心理老师或专业人员获得支持。",
      ],
    },
    adviceOptionsByRisk: buildFiveTierAdvice(
      [
        {
          action: "在感到紧绷时练习 4-2-6 缓慢呼吸（吸气 4 秒、停顿 2 秒、呼气 6 秒），连续 5 轮。",
          evidenceRef: "NICE-CG113-Relaxation",
        },
        {
          action: "每天固定预留 10 分钟“担忧记录时段”，将脑中反复出现的担心写到纸面并区分可控与不可控项。",
          evidenceRef: "CBT-GAD-WorryTime",
        },
        {
          action: "减少睡前两小时的咖啡因摄入与高频刷屏，帮助身体逐步降低警觉水平。",
          evidenceRef: "APA-Anxiety-SelfCare",
        },
      ],
      {
        action: "针对轻度紧张的特定日程提前列出最小准备清单，并在睡前做 5 分钟肩颈放松拉伸。",
        evidenceRef: "NICE-CG113-GuidedSelfHelp",
      },
      {
        action: "主动与心理老师或医院心理科沟通近期高频紧张体验，获得系统性的压力缓解指导。",
        evidenceRef: "NICE-CG113-SteppedCare",
      }
    ),
    questionOptions: [
      { focus: "担忧主题", question: "最近两周让你最常反复琢磨、难以停下来的事情主要集中在哪些方面？" },
      { focus: "躯体反应", question: "紧张或着急的时候，身体上通常会有哪些感觉，比如坐立难安或肩颈发紧？" },
      { focus: "触发场景", question: "这种紧绷感在课堂、考试前、人际场合还是晚上休息前更明显？" },
      { focus: "缓解经验", question: "以前遇到类似紧张状态时，有哪些做法曾帮你稍微缓和下来？" },
      { focus: "支持需求", question: "在接下来的一两周里，你希望老师或家人能在哪些具体环节提供协助？" },
    ],
    riskFocusByRisk: {
      NONE: ["日常压力调节"],
      LOW: ["轻度紧张与阶段性担忧", "日常放松习惯"],
      MEDIUM: ["过度担忧频率", "难以放松体验", "考前或人际压力源"],
      HIGH: ["高强度焦虑负荷", "惊恐或明显躯体紧绷", "回避行为风险"],
      CRITICAL: ["极高焦虑负荷复核", "紧急安全支持"],
    },
    referralCriteria: [
      "若持续性焦虑已导致明显回避课堂、反复惊恐体验或严重失眠，建议转介专业机构进一步评估。",
    ],
  },
  "DASS-21": {
    stateOptionsByRisk: {
      NONE: [
        "过去一周抑郁、焦虑与压力三个维度整体处于平稳范围，情绪负荷可控。",
        "本次三维自评未见明显失衡，继续保持规律休息与适度运动即可。",
      ],
      LOW: [
        "过去一周情绪三维中存在轻度波动维度，建议结合具体分项得分关注早期压力信号。",
        "本次三维自评提示部分维度出现轻度紧绷或低落倾向，及时安排休整有助于平稳回落。",
      ],
      MEDIUM: [
        "过去一周情绪三维中存在维度达到中度关注区间，建议结合具体分项得分定位主要压力来源。",
        "本次作答反映部分情绪或应激维度负荷上升，适合通过分段减压与倾诉及时调整。",
      ],
      HIGH: [
        "过去一周至少一个情绪维度处于高负荷区间，建议优先关注分项得分最高的维度并尽快获得面对面支持。",
        "本次三维筛查提示情绪与压力承压较重，建议尽快与心理老师或专业人员进一步核实。",
      ],
      CRITICAL: [
        "过去一周情绪负荷极高，建议尽快联系心理老师或专业人员面对面跟进。",
      ],
    },
    adviceOptionsByRisk: buildFiveTierAdvice(
      [
        {
          action: "对照抑郁、焦虑与压力三项分值，优先针对分值最高的一项制定本周微调计划。",
          evidenceRef: "DASS21-ProfileGuidedSelfCare",
        },
        {
          action: "在连续学习或工作 45 分钟后进行 5 分钟离座拉伸与深呼吸，打断持续紧绷循环。",
          evidenceRef: "WHO-StressManagement-DoingWhatMatters",
        },
        {
          action: "记录本周情绪波动最明显的两个时段，观察与睡眠、任务量或人际事件的关联。",
          evidenceRef: "CBT-SelfMonitoring",
        },
      ],
      {
        action: "查看三项中出现轻度抬升的维度，在接下来一周每天固定留出 20 分钟无任务缓冲时间。",
        evidenceRef: "WHO-StressManagement-EarlyPacing",
      },
      {
        action: "带着本次三维分项结果与学校心理老师或专业人员交流，优先缓解负荷最高的维度压力。",
        evidenceRef: "DASS21-ClinicalFollowUp",
      }
    ),
    questionOptions: [
      { focus: "分项核实", question: "对照抑郁、焦虑和压力三个方面，你觉得最近哪一类感受对自己影响最大？" },
      { focus: "压力来源", question: "过去一周里，有没有发生特别消耗心力或打乱节奏的事件？" },
      { focus: "恢复能力", question: "在一天结束或周末时，你目前还能通过哪些方式让自己真正松弛下来？" },
      { focus: "身心联动", question: "压力较大时，是否会伴随心跳加快、口干发紧或特别容易烦躁的情况？" },
      { focus: "后续支持", question: "如果把接下来一周的负荷调低一点，你觉得最需要调整的是哪一件事？" },
    ],
    riskFocusByRisk: {
      NONE: ["三维情绪平衡"],
      LOW: ["三维中存在轻度波动分项", "阶段性压力缓冲"],
      MEDIUM: ["单维或多维中度负荷", "压力恢复不足"],
      HIGH: ["三维高负荷预警", "叠加情绪消耗", "面谈优先核查"],
      CRITICAL: ["三维极高负荷预警", "优先面谈支持"],
    },
    referralCriteria: [
      "DASS-21 任一维度进入重度或极重度区间且经面谈确认持续影响日常功能时，建议转介专业机构。",
    ],
  },
  K10: {
    stateOptionsByRisk: {
      NONE: [
        "近四周整体心理困扰水平较低，日常情绪韧性与精力状态较为平稳。",
        "本次作答显示近一个月未积累明显心理疲惫，可维持现有自我照顾习惯。",
      ],
      LOW: [
        "近四周已出现轻度心理困扰（总分达 20–24 轻度临界区间），提示近期精力消耗偏高，建议适度减负。",
        "本次自评反映近一个月有轻度疲惫或紧绷累积，及时调整作息与压力分配有助于恢复。",
      ],
      MEDIUM: [
        "近四周心理困扰感受处于中度区间，疲惫、紧张或沮丧感出现频率有所增加。",
        "本次筛查提示近一个月身心负荷偏高，建议及时梳理压力并增加恢复性活动。",
      ],
      HIGH: [
        "近四周心理困扰处于较高负荷区间，建议尽快与心理老师或专业人员面谈，了解整体生活压力与支持需求。",
        "本次自评显示近期精力透支与情绪负担较重，建议优先获得面对面评估与支持。",
      ],
      CRITICAL: [
        "近四周心理困扰极高，建议尽快联系身边支持资源或专业机构面谈。",
      ],
    },
    adviceOptionsByRisk: buildFiveTierAdvice(
      [
        {
          action: "梳理近四周最耗费精力的三项事务，尝试暂缓或分担其中一项非紧急任务。",
          evidenceRef: "WHO-StressManagement-Pacing",
        },
        {
          action: "保持固定起床与入睡窗口，避免因熬夜进一步放大白天的疲惫与无力感。",
          evidenceRef: "SleepFoundation-CircadianAnchor",
        },
        {
          action: "主动约一次与家人、好友或心理老师的简短对话，把积压的困扰说出来。",
          evidenceRef: "K10-PrimaryCare-FollowUp",
        },
      ],
      {
        action: "针对轻度心理疲惫，本周安排至少两次 30 分钟的脱离屏幕休息，并在两周后复测观察趋势。",
        evidenceRef: "K10-EarlySelfCare",
      },
      {
        action: "建议尽快向学校心理中心或医院心理科说明近四周持续疲惫与紧绷体验，获得专业跟进。",
        evidenceRef: "K10-HighDistress-Referral",
      }
    ),
    questionOptions: [
      { focus: "困扰历程", question: "过去这一个月里，疲惫或紧绷的状态是持续存在的，还是集中在某几天？" },
      { focus: "生活事件", question: "近期学习安排、家庭沟通或人际关系上有没有让你觉得特别费力的变化？" },
      { focus: "自我感受", question: "当你觉得提不起劲或坐立难安时，内心最常冒出怎样的念头？" },
      { focus: "保护因素", question: "这一个月里，有没有哪段时光或哪件事让你感觉状态好一些？" },
      { focus: "支持安排", question: "接下来你希望学校或身边人用什么方式为你分担压力？" },
    ],
    riskFocusByRisk: {
      NONE: ["心理困扰基线"],
      LOW: ["轻度心理困扰临界（20–24）", "精力消耗预警"],
      MEDIUM: ["近一月中度困扰", "精力消耗与紧张"],
      HIGH: ["重度非特异性心理困扰", "持续无助感复核"],
      CRITICAL: ["极高心理困扰复核", "安全支持优先"],
    },
    referralCriteria: [
      "K10 得分 ≥ 30 且经面谈确认近一个月功能持续下降时，建议安排专业心理或医院科室外转评估。",
    ],
  },
  "PHQ-15": {
    stateOptionsByRisk: {
      NONE: [
        "近四周常见躯体不适困扰较少，整体身体舒适度与精力状态相对稳定。",
        "本次自评未提示明显躯体负荷累积，保持规律作息与适度活动有益健康。",
      ],
      LOW: [
        "近四周存在轻度身体不适困扰（如偶发疲倦、头痛或肠胃波动），建议兼顾规律作息与压力疏解。",
        "本次自评提示轻度躯体不适信号，如某项症状持续反复，建议结合常规体检核实。",
      ],
      MEDIUM: [
        "近四周身体不适症状达到中度关注区间，建议同时留意生理健康排查与近期情绪压力状态。",
        "本次作答反映头痛、疲倦或肠胃等不适出现较多，身心双线关注更为稳妥。",
      ],
      HIGH: [
        "近四周多项躯体不适困扰较为显著，建议先安排规范医学体检排除器质性原因，并同步接受心理支持。",
        "本次筛查显示身体不适负荷较高，建议尽快与校医、家长或专业门诊沟通核查。",
      ],
      CRITICAL: [
        "近期躯体不适负荷极高，请优先安排规范医学检查并同步获取心理支持。",
      ],
    },
    adviceOptionsByRisk: buildFiveTierAdvice(
      [
        {
          action: "记录近期最常出现的 2 至 3 种身体不适发生时间与持续时长，便于必要时向医生客观说明。",
          evidenceRef: "PHQ15-SymptomDiary",
        },
        {
          action: "每天安排 10 分钟渐进式肌肉放松练习，帮助缓解因长期紧绷引发的头颈与胃部不适。",
          evidenceRef: "CBT-Somatic-PMR",
        },
        {
          action: "保证三餐规律、水分充足与适度拉伸，避免空腹熬夜加重身体负担。",
          evidenceRef: "WHO-HealthyLifestyle",
        },
      ],
      {
        action: "观察轻度身体不适是否集中在熬夜、赶任务或情绪紧张之后，提前做好饮食与休息缓冲。",
        evidenceRef: "PHQ15-MindBodyLink",
      },
      {
        action: "尽快联系家长或校医安排一次常规身体排查，并结合心理老师梳理近期压力负荷。",
        evidenceRef: "PHQ15-MedicalAndPsychFollowUp",
      }
    ),
    questionOptions: [
      { focus: "症状分布", question: "最近四周里，哪一两种身体不舒服最常打断你的学习或休息？" },
      { focus: "医学排查", question: "这些身体不适之前是否去医院或校医室检查过，检查结果怎样？" },
      { focus: "压力关联", question: "你有没有注意到，在压力变大、考试前或情绪低落时，身体不适会不会更明显？" },
      { focus: "作息饮食", question: "近期的睡眠时长、三餐规律和运动量整体处于怎样的状态？" },
      { focus: "协助需求", question: "在缓解这些日常不适方面，是否需要协助和家长沟通做一次常规体检？" },
    ],
    riskFocusByRisk: {
      NONE: ["躯体舒适度基线"],
      LOW: ["轻度躯体不适波动", "作息与压力关联观察"],
      MEDIUM: ["中度躯体症状负荷", "压力相关躯体反应"],
      HIGH: ["高频多发躯体不适", "优先医学排查与身心协同跟进"],
      CRITICAL: ["重度躯体警讯复核", "优先医学排查"],
    },
    referralCriteria: [
      "躯体不适持续加重或伴随胸痛、晕厥等警讯症状时，应优先建议前往综合医院内科排查，并同步评估心理压力。",
    ],
  },
  AIS: {
    stateOptionsByRisk: {
      NONE: [
        "近一个月睡眠节律与主观睡眠质量整体良好，日间精力未见明显受影响。",
        "本次作答未达失眠关注阈值，继续保持规律的睡眠习惯即可。",
      ],
      LOW: [
        "近一个月存在轻度或边缘睡眠波动（总分 4–5 分），建议尽早规范睡前节律防止演变为持续失眠。",
        "本次自评提示入睡时长或夜间醒来略有波动，优化睡前环境与固定起床时间会有明显帮助。",
      ],
      MEDIUM: [
        "近一个月入睡、夜间维持或日间困倦已达失眠关注阈值（≥6 分），建议系统调整睡前习惯与作息节律。",
        "本次自评提示睡眠质量出现一定困扰，尽早建立稳定作息有助于改善恢复效果。",
      ],
      HIGH: [
        "近一个月失眠困扰较为明显并已波及白天状态，建议尽快联系心理老师或医院睡眠门诊进一步评估。",
        "本次筛查显示睡眠负荷较高，建议优先排查作息、情绪压力与环境因素。",
      ],
      CRITICAL: [
        "近期睡眠障碍负荷极高，建议尽快联系睡眠门诊或心理专业人员评估。",
      ],
    },
    adviceOptionsByRisk: buildFiveTierAdvice(
      [
        {
          action: "固定每天早晨起床时间（含周末波动不超过 1 小时），以稳定生物钟节律。",
          evidenceRef: "CBT-I-RegularWakeTime",
        },
        {
          action: "睡前 45 分钟远离强光电子屏幕，改用温水洗漱、纸质阅读或轻柔拉伸过渡入睡。",
          evidenceRef: "CBT-I-WindDownRoutine",
        },
        {
          action: "若躺床超过 20 至 30 分钟仍清醒，可起身在昏暗处静坐放松，有困意再回到床上。",
          evidenceRef: "CBT-I-StimulusControl",
        },
      ],
      {
        action: "记录一周睡眠日记（上床、入睡与醒来时间），在轻度波动期及时减少午后过长补觉。",
        evidenceRef: "CBT-I-SleepDiary",
      },
      {
        action: "带上近两周睡眠记录联系心理老师或医院睡眠门诊，获得系统性的睡眠节律评估。",
        evidenceRef: "AASM-InsomniaFollowUp",
      }
    ),
    questionOptions: [
      { focus: "睡眠模式", question: "最近一个月里，睡眠问题主要是入睡很慢、半夜容易醒，还是醒得太早？" },
      { focus: "睡前习惯", question: "晚上准备睡觉前一小时，你通常在做什么，手机或学习任务会延续到几点？" },
      { focus: "日间影响", question: "睡眠不足对白天上课注意力、情绪耐受度或午后困倦带来了怎样的影响？" },
      { focus: "环境情绪", question: "躺下睡不着时，脑海里通常在想些什么，宿舍或家里的睡眠环境是否安静？" },
      { focus: "改善尝试", question: "之前尝试过哪些调整睡眠的方法，哪一种对你有一点帮助？" },
    ],
    riskFocusByRisk: {
      NONE: ["睡眠节律保持"],
      LOW: ["轻度边缘睡眠波动（4–5 分）", "睡前习惯优化"],
      MEDIUM: ["失眠筛查临界阳性（≥6）", "日间功能轻度受影响"],
      HIGH: ["显著睡眠障碍负荷", "情绪与失眠双向叠加风险"],
      CRITICAL: ["极重度睡眠困扰复核", "及时专业转介"],
    },
    referralCriteria: [
      "若每周超过 3 晚显著失眠且持续超过 1 个月，或伴随明显情绪恶化，建议转介医院睡眠门诊或心理科评估。",
    ],
  },
  "PCL-5": {
    stateOptionsByRisk: {
      NONE: [
        "近一个月与负性经历相关的应激反应水平较低，当前日常情绪与警觉状态总体平稳。",
        "本次作答未显示明显的创伤应激聚集特征，日常支持与稳定生活节奏有助于持续恢复。",
      ],
      LOW: [
        "近一个月存在轻度应激反应线索（未达 31 分临界线），建议保持生活规律并减少重复暴露于触发信息。",
        "本次自评提示部分应激体验略有波动，在安全环境中获得亲友理解有助于平稳过渡。",
      ],
      MEDIUM: [
        "近一个月与压力事件相关的回忆、回避或紧绷反应达到重点关注区间，建议在安全信任的环境中获得专业倾听。",
        "本次筛查提示部分应激维度较为活跃，放慢节奏、增强当下安全感练习有助于缓冲。",
      ],
      HIGH: [
        "近一个月创伤应激负荷显著，多维度反应集中出现，建议尽快联系受过创伤知情训练的专业心理或医疗人员评估。",
        "本次作答达到高关注区间，建议优先确保当前生活安全与稳定支持，不必独自硬扛。",
      ],
      CRITICAL: [
        "近期创伤应激负荷极高，请优先确认当下环境安全并尽快联系创伤知情专业人员支持。",
      ],
    },
    adviceOptionsByRisk: buildFiveTierAdvice(
      [
        {
          action: "当痛苦画面或紧张感突然涌现时，使用“5-4-3-2-1 感官着陆法”把注意力带回当下安全环境。",
          evidenceRef: "ISTSS-GroundingTechnique",
        },
        {
          action: "保持三餐、睡眠与日常活动的可预测性，减少反复浏览容易触发痛苦回忆的刺激内容。",
          evidenceRef: "WHO-PFA-Stabilization",
        },
        {
          action: "在感到负荷过重时，优先联系信任的长辈、心理老师或专业心理咨询师陪伴梳理。",
          evidenceRef: "NICE-NG116-SupportiveCare",
        },
      ],
      {
        action: "遇到轻度应激紧绷时允许自己暂停几分钟，通过缓慢呼气与熟悉的环境物品恢复安定感。",
        evidenceRef: "WHO-PFA-SelfRegulation",
      },
      {
        action: "优先联系受过创伤知情训练的心理咨询师或医院心理科，在安全可控的节奏下开展专业评估。",
        evidenceRef: "NICE-NG116-TraumaInformedReferral",
      }
    ),
    questionOptions: [
      { focus: "安全感建立", question: "在当前的校园和生活环境里，你觉得现在整体上是安全、可预测的吗？" },
      { focus: "日常影响", question: "不需要复述事件细节，近期哪些反应（比如睡眠、专注或紧绷感）对你影响最大？" },
      { focus: "触发线索", question: "在日常学习生活中，有没有某些特定场景容易让你突然觉得高度警惕或想立刻离开？" },
      { focus: "稳定策略", question: "当脑海里反复浮现令人难受的记忆时，目前什么方法能帮你最快回到当下？" },
      { focus: "支持网络", question: "身边有哪些你感到安心、可以随时求助的老师、家人或朋友？" },
    ],
    riskFocusByRisk: {
      NONE: ["应激恢复稳定性"],
      LOW: ["轻度应激反应线索", "安全感与日常节律维护"],
      MEDIUM: ["创伤应激临界信号", "回避或高警觉反应"],
      HIGH: ["多簇创伤应激高负荷", "需创伤知情专业转介", "严禁约谈中强行追问创伤细节"],
      CRITICAL: ["创伤应激紧急安全评估", "严禁追问细节"],
    },
    referralCriteria: [
      "PCL-5 总分 ≥ 31 且多簇症状持续影响日常安全感与功能时，建议遵循创伤知情原则，避免逼问细节并尽快转介专业机构。",
    ],
  },
  RSES: {
    stateOptionsByRisk: {
      NONE: [
        "本次自评显示自我价值感处于稳定健康的区间，能够相对客观地接纳自身优势与不足。",
        "当前整体自我评价较为积极平稳，有助于面对日常学业与人际挑战。",
      ],
      LOW: [
        "本次自评显示自我评价存在轻度波动，近期面对压力时可能偶尔出现自我怀疑。",
        "当前自尊感受略有起伏，增加具体积极记录与温和自我对话有助于巩固信心。",
      ],
      MEDIUM: [
        "本次自评提示自我评价偏低（低于 15 分经验线），近期可能容易对自己要求苛刻或过度放大挫折体验。",
        "当前自我认同处于需要温柔呵护的区间，增加具体成就感记录与正向反馈会很有帮助。",
      ],
      HIGH: [
        "本次作答反映自我价值感显著偏低，可能伴随较强的自我否定或无力感，建议尽快与心理老师深入交流。",
        "当前自我评价负荷较重，建议主动寻求专业心理支持并留意是否伴随情绪低落。",
      ],
      CRITICAL: [
        "当前自我否定负荷极高，建议尽快与心理老师或专业人员面对面沟通。",
      ],
    },
    adviceOptionsByRisk: buildFiveTierAdvice(
      [
        {
          action: "每天睡前写下 2 件当天自己认真完成或努力尝试的小事，练习以具体事实替代笼统自责。",
          evidenceRef: "CBT-SelfEsteem-PositiveLog",
        },
        {
          action: "觉察内心苛责自己的想法时，试着用“如果是好朋友遇到同样情况，我会怎么对他说”来回应自己。",
          evidenceRef: "MSC-SelfCompassion",
        },
        {
          action: "参与一项自己感兴趣且难度适中的活动或社团协作，在真实体验中重建掌控感。",
          evidenceRef: "PositivePsych-MasteryExperience",
        },
      ],
      {
        action: "遇到表现不如预期时，区分“这件事没做好”和“我这个人不行”，避免一次挫折泛化为全盘否定。",
        evidenceRef: "CBT-CognitiveReframing",
      },
      {
        action: "建议近期主动与心理老师交流长期自我苛责的体验，在安全关系中重建稳定的自我认同。",
        evidenceRef: "RSES-SupportiveCounseling",
      }
    ),
    questionOptions: [
      { focus: "自我评价", question: "最近在哪些事情上，你最容易觉得自己做得不够好或对自己感到失望？" },
      { focus: "比较压力", question: "平时是否常把自己的表现和身边同学或外部标准做比较，这会带来怎样的感受？" },
      { focus: "优势发掘", question: "如果从朋友或家人的角度来看，你觉得他们会欣赏你身上的哪些特点？" },
      { focus: "情绪联动", question: "对自己评价偏低的感觉，是否也会连带影响你近期参加集体活动或表达想法的意愿？" },
      { focus: "支持方式", question: "在校园生活里，怎样的反馈或鼓励方式会让你觉得比较真诚、有帮助？" },
    ],
    riskFocusByRisk: {
      NONE: ["健康自我认同"],
      LOW: ["阶段性自我评价波动"],
      MEDIUM: ["自我价值感偏低（<15）", "过度自我批评倾向"],
      HIGH: ["显著自我否定", "需同步核查抑郁与孤立风险"],
      CRITICAL: ["极度自我否定与安全核查"],
    },
    referralCriteria: [
      "若显著低自尊伴随持续自我否定、社交退缩或情绪低落，建议安排持续心理辅导并在必要时转介专业评估。",
    ],
  },
  MSPSS: {
    stateOptionsByRisk: {
      NONE: [
        "你目前主观感知到的社会支持网络较为充分，家庭、朋友或重要他人为你提供了良好的情感缓冲。",
        "本次自评显示外部支持资源丰富，这是维护心理韧性的重要保护因素。",
      ],
      LOW: [
        "你当前感知到的社会支持处于中等水平，不同关系维度可能存在冷暖不均，可在薄弱维度逐步增进联结。",
        "本次自评提示身边已有一定支持资源，但仍有拓展空间，主动表达具体需求会让支持更落地。",
      ],
      MEDIUM: [
        "本次自评反映当前主观感知到的社会支持较薄弱（总均分低于 3.0），可能较常感到孤单或遇到困难时不知向谁开口。",
        "当前支持网络得分偏低，建议借助学校心理中心与信任的老师逐步建立安全稳定的联结。",
      ],
      HIGH: [
        "当前感知到的外部支持非常薄弱，建议尽快联系心理老师或信任的长辈共同梳理支持资源。",
      ],
      CRITICAL: [
        "当前社会支持严重不足，请优先联系身边老师、家人或心理支持热线。",
      ],
    },
    adviceOptionsByRisk: buildFiveTierAdvice(
      [
        {
          action: "从家人、朋友或老师中选择最容易沟通的一位，本周主动发起一次 10 分钟的日常聊天。",
          evidenceRef: "SocialConnection-SmallStep",
        },
        {
          action: "遇到困难时尝试用具体语句表达需要（例如“我只需要你听我说五分钟”），降低开口门槛。",
          evidenceRef: "IPT-CommunicationSkills",
        },
        {
          action: "参加一次低压力的兴趣小组或校园活动，在不强求深交的前提下增加良性互动。",
          evidenceRef: "WHO-SocialConnectedness",
        },
      ],
      {
        action: "对照家庭、朋友与重要他人三项均分，挑选偏低的一项在本周增加一次轻松的双向互动。",
        evidenceRef: "MSPSS-DimensionBalance",
      },
      {
        action: "如近期持续感到孤立无援，可直接前往学校心理中心预约一次安全、保密的沟通。",
        evidenceRef: "SchoolCounseling-SupportAccess",
      }
    ),
    questionOptions: [
      { focus: "支持结构", question: "在家人、朋友和身边信任的大人中，目前你觉得哪一方最容易让你安心开口？" },
      { focus: "求助顾虑", question: "当心里有烦心事时，平时是什么让你犹豫、不太好意思向身边人倾诉？" },
      { focus: "人际变化", question: "最近在班级人际关系或家庭沟通上，有没有出现让你觉得疏远的变化？" },
      { focus: "期望支持", question: "当你压力很大时，你更希望别人提供倾听安慰，还是一起想办法解决具体问题？" },
      { focus: "校园联结", question: "在学校里，有没有哪项活动、社团或老师会让你觉得比较自在？" },
    ],
    riskFocusByRisk: {
      NONE: ["良好社会支持保护因素"],
      LOW: ["中等社会支持（维度可进一步均衡）", "主动求助习惯培养"],
      MEDIUM: ["社会支持薄弱（<3.0）", "心理孤立风险关注"],
      HIGH: ["社会支持严重缺乏", "高孤立风险协同跟进"],
      CRITICAL: ["孤立与安全风险联动复核"],
    },
    referralCriteria: [
      "若低社会支持叠加明显情绪困扰或家庭沟通阻断，建议心理老师协调班主任与家校沟通机制提供定向支持。",
    ],
  },
  "WHO-5": {
    stateOptionsByRisk: {
      NONE: [
        "近两周整体主观心理活力与积极体验处于良好区间，日常精神状态较为充沛。",
        "本次自评反映近期心情愉悦度与精力恢复较为理想，可继续保持现有生活节律。",
      ],
      LOW: [
        "近两周主观心理活力略有波动，建议留出规律休整时间以保持积极能量。",
      ],
      MEDIUM: [
        "近两周主观幸福感与精力指数低于 50 分参考线，提示近期恢复不足或积极体验偏少。",
        "本次自评显示日常活力有所下滑，建议增加休息恢复并关注是否伴随持续情绪低落。",
      ],
      HIGH: [
        "近两周主观心理活力显著偏低（≤28 分），建议结合情绪量表进一步筛查，并尽快与心理老师或专业人员交流。",
        "本次自评提示积极情绪体验大幅减少，建议优先关注休息、压力减负与专业支持。",
      ],
      CRITICAL: [
        "近期主观心理活力极低，建议尽快联系心理老师或专业人员面谈。",
      ],
    },
    adviceOptionsByRisk: buildFiveTierAdvice(
      [
        {
          action: "每天刻意留出 20 分钟做一件不以成绩或效率为目的、单纯让你放松的小事。",
          evidenceRef: "WHO5-WellbeingRestoration",
        },
        {
          action: "观察过去一周中哪天醒来最清醒，复盘前一晚的入睡时间与活动安排并尽量复用。",
          evidenceRef: "SleepHygiene-EnergyAudit",
        },
        {
          action: "若低活力状态持续超过两周，建议补充完成情绪筛查并与学校心理中心交流。",
          evidenceRef: "WHO5-TwoStepScreening",
        },
      ],
      {
        action: "本周尝试增加两次规律轻运动或户外接触，提升白天的精神唤醒度与情绪愉悦感。",
        evidenceRef: "WHO-PhysicalActivity-Mood",
      },
      {
        action: "建议补充完成 PHQ-9 情绪筛查，并尽快预约学校心理老师进行面对面沟通。",
        evidenceRef: "WHO5-LowScore-FollowUp",
      }
    ),
    questionOptions: [
      { focus: "活力变化", question: "最近两周里，平时原本能让你感到开心或投入的事情，现在还有同样的吸引力吗？" },
      { focus: "精力恢复", question: "早晨醒来时，通常觉得休息够了，还是经常觉得还没恢复过来？" },
      { focus: "生活节奏", question: "近期的学习与日常安排是否排得过满，留给喘息和兴趣的时间有多少？" },
      { focus: "情绪补充", question: "除了精力偏低之外，最近有没有同时觉得心情压抑或容易紧张？" },
      { focus: "微小改善", question: "如果本周只需要增加一件能让自己充电的小事，你会先选什么？" },
    ],
    riskFocusByRisk: {
      NONE: ["积极心理活力良好"],
      LOW: ["心理活力轻度波动"],
      MEDIUM: ["主观幸福感偏低（<50）", "恢复时间不足"],
      HIGH: ["心理活力显著低迷（≤28）", "建议联动 PHQ-9 二次筛查"],
      CRITICAL: ["活力极度低迷复核"],
    },
    referralCriteria: [
      "WHO-5 换算分 ≤ 28 或持续低于 50 且伴随明显兴趣丧失时，建议面谈补充评估并按需转介专业机构。",
    ],
  },
  SWLS: {
    stateOptionsByRisk: {
      NONE: [
        "你当前对整体生活状态总体感到满意，生活节奏与个人期望之间保持着较良性的匹配。",
        "本次自评反映整体生活满意度处于积极区间，有助于维持稳定的内在动力。",
      ],
      LOW: [
        "你当前对整体生活处于中性或略微不满意区间，说明生活中已有若干细节未达到期待，适合温和梳理改善点。",
        "本次自评提示生活体验存在轻度落差，挑选一个可控的小板块先做微调有助于逐步提升满意度。",
      ],
      MEDIUM: [
        "你目前对整体生活的满意度偏低（不满意区间），说明现实生活某些环节与内心期待存在较明显落差。",
        "本次自评提示当前生活体验存在一定不满或消耗，聚焦可控小目标并寻求支持有助于逐步改善。",
      ],
      HIGH: [
        "本次自评显示当前对整体生活满意度显著偏低（非常不满意区间），建议尽快与信任的心理老师或专业人员沟通，梳理核心困境。",
        "当前对生活整体的挫败感较强，建议优先获得情绪支持与现实压力缓冲。",
      ],
      CRITICAL: [
        "当前生活满意度极低，建议尽快联系身边支持资源或专业心理人员沟通。",
      ],
    },
    adviceOptionsByRisk: buildFiveTierAdvice(
      [
        {
          action: "将生活拆分为学业、睡眠、人际、兴趣四个板块，选出最容易提升 1 分的一个板块先做小调整。",
          evidenceRef: "LifeSatisfaction-DomainMapping",
        },
        {
          action: "减少与他人高光片段的盲目横向对比，把注意力放回自己本周可掌控的日常进展。",
          evidenceRef: "PositivePsych-IntrinsicGoals",
        },
        {
          action: "和信任的长辈或朋友谈谈近期最让你觉得卡住的现实环节，看看是否有外部资源可借力。",
          evidenceRef: "SolutionFocused-ResourceCheck",
        },
      ],
      {
        action: "针对略感不满意的生活片段，写下 1 个本周就能落地的小改善动作并观察完成后的主观体验。",
        evidenceRef: "SolutionFocused-SmallExperiment",
      },
      {
        action: "建议主动与心理老师梳理长期感到卡顿或挫败的现实压力，避免负面体验持续累积。",
        evidenceRef: "SWLS-LowSatisfaction-Support",
      }
    ),
    questionOptions: [
      { focus: "期望落差", question: "如果把生活分成学业、家庭、同伴和个人时间，目前哪一块最让你觉得不太如愿？" },
      { focus: "阶段变化", question: "这种不太满意的感觉是近期某件事后突然出现的，还是慢慢累积起来的？" },
      { focus: "满意片段", question: "在目前的生活里，有没有哪一小部分其实还算不错、是你希望保留的？" },
      { focus: "核心期待", question: "如果接下来一个月能发生一个小改变让你觉得好受一些，你最希望改变什么？" },
      { focus: "支持资源", question: "在推进这个小改变的过程中，你觉得哪些人或资源可以帮到你？" },
    ],
    riskFocusByRisk: {
      NONE: ["生活满意度稳定"],
      LOW: ["生活满意度中性/略低", "局部现实期望落差"],
      MEDIUM: ["生活满意度偏低（不满意）", "现实压力消耗"],
      HIGH: ["生活满意度极低（非常不满意）", "需同步评估无望感与情绪负荷"],
      CRITICAL: ["极低生活满意度与安全核查"],
    },
    referralCriteria: [
      "若极低生活满意度伴随明显无望感、情绪持续恶化或社会退缩，建议安排心理老师持续跟进并视情转介。",
    ],
  },
  AUDIT: {
    stateOptionsByRisk: {
      NONE: [
        "本次自评显示饮酒相关行为处于低风险区间，继续保持健康理性的生活习惯即可。",
        "当前未提示有害饮酒风险特征，保持对健康边界的自觉意识十分有益。",
      ],
      LOW: [
        "本次自评显示饮酒行为处于轻度关注边缘，建议继续严守饮酒上限并避免在压力大时借酒放松。",
      ],
      MEDIUM: [
        "本次自评提示饮酒行为达到有害风险关注区间（≥8 分），建议主动设定饮酒上限并留意是否存在借酒缓解压力的情况。",
        "当前饮酒频率或单次摄入量偏高，及早减少摄入有助于避免对睡眠、学业和健康产生累积影响。",
      ],
      HIGH: [
        "本次筛查显示饮酒风险负荷较高，建议尽快与专业医生、心理老师或成瘾医学科沟通，获得科学安全的减量支持。",
        "当前饮酒模式可能已对身心健康或日常安全带来显著风险，建议优先接受专业评估。",
      ],
      CRITICAL: [
        "当前饮酒风险极高，请尽快联系专业医疗机构或心理支持人员评估。",
      ],
    },
    adviceOptionsByRisk: buildFiveTierAdvice(
      [
        {
          action: "设定清晰的“无酒精日”与单次饮用上限，在聚会场合提前准备无酒精饮品替代。",
          evidenceRef: "WHO-AUDIT-BriefIntervention",
        },
        {
          action: "留意自己通常在什么情绪或社交压力下更想喝酒，提前准备运动、倾诉等替代减压方式。",
          evidenceRef: "MI-TriggerManagement",
        },
        {
          action: "如发现自己难以按计划减少饮酒，建议主动前往医院心理科或戒酒门诊寻求专业协助。",
          evidenceRef: "WHO-AUDIT-ReferralGuidance",
        },
      ],
      {
        action: "记录近期饮酒的场合与饮用量，提前为社交聚会准备拒绝劝酒的礼貌话术。",
        evidenceRef: "WHO-AUDIT-PreventiveGuidance",
      },
      {
        action: "鉴于当前风险分值较高，建议尽快在家长或老师协助下前往专业医学门诊开展进一步评估。",
        evidenceRef: "WHO-AUDIT-SpecialistReferral",
      }
    ),
    questionOptions: [
      { focus: "饮酒情境", question: "平时在哪些场合或心情状态下，你更容易出现饮酒或喝得比计划多的情况？" },
      { focus: "功能影响", question: "饮酒有没有对第二天的睡眠、上课出勤、情绪状态或人身安全产生过影响？" },
      { focus: "减压替代", question: "除了饮酒之外，平时压力大或心情不好时还有哪些方式能帮你放松？" },
      { focus: "改变意愿", question: "对于把饮酒频率或饮酒量降下来，你目前自己是怎么想的？" },
      { focus: "支持环境", question: "身边朋友、同学或家人对你的饮酒习惯有什么看法，谁能支持你做出调整？" },
    ],
    riskFocusByRisk: {
      NONE: ["饮酒行为低风险"],
      LOW: ["饮酒行为轻度边缘观察"],
      MEDIUM: ["有害饮酒临界预警（≥8）", "社交或情绪性饮酒线索"],
      HIGH: ["高危饮酒或疑似依赖风险（≥20）", "优先专业医学评估与安全教育"],
      CRITICAL: ["极高饮酒安全风险复核"],
    },
    referralCriteria: [
      "AUDIT 得分 ≥ 20 或第 9–10 题提示饮酒致伤及他人担忧时，建议按校方规范尽快转介专业医疗机构评估。",
    ],
  },
  "SCL-90": {
    stateOptionsByRisk: {
      NONE: [
        "本次综合症状自评总体处于平稳区间，各因子未见明显持续困扰。",
        "近期身心症状负荷较低，保持规律作息与情绪觉察有助于继续维持稳定状态。",
      ],
      LOW: [
        "本次综合自评存在轻度症状波动，尚未达到因子关注线，可留意得分相对偏高的具体体验。",
        "近期在个别身心维度出现轻度不适波动，建议结合近期压力事件适当放慢节奏。",
      ],
      MEDIUM: [
        "本次综合自评达到关注线（总分 ≥ 160、阳性项偏多或存在因子均分 ≥ 2），建议重点梳理困扰集中的维度并与专业人员沟通。",
        "近期多维度身心困扰已形成一定累积，及时寻求学校心理老师或医院心理科支持有助于早做调适。",
      ],
      HIGH: [
        "本次综合自评显示身心症状负荷明显偏高（总分较高或存在因子均分 ≥ 3），建议尽快联系医院精神心理科或专业咨询人员开展面对面评估。",
        "多个症状维度的不适体验较为集中且强烈，强烈建议优先寻求专业面谈与系统支持。",
      ],
      CRITICAL: [
        "本次筛查触发安全关注信号，请立即优先保障当前安全，并尽快联系身边信任的亲友、老师或医院急诊/精神心理科。",
      ],
    },
    adviceOptionsByRisk: buildFiveTierAdvice(
      [
        {
          action: "对照本次得分最高的 2 至 3 个因子，记录近一周最容易引发这些身心不适的具体场景。",
          evidenceRef: "SCL90-SymptomMapping",
        },
        {
          action: "优先稳住睡眠、规律饮食与每日 20 分钟轻度活动等基础生理节律，为情绪恢复打底。",
          evidenceRef: "WHO-mhGAP-BaselineRhythm",
        },
        {
          action: "带着本次各因子得分概况，与学校心理老师或专业咨询人员展开一次结构化沟通。",
          evidenceRef: "Clinical-Screening-FollowUp",
        },
      ],
      {
        action: "连续观察一周内轻度波动因子的变化趋势，避免熬夜与高强度连续透支。",
        evidenceRef: "SCL90-EarlySelfMonitoring",
      },
      {
        action: "鉴于存在明显偏高的症状因子，建议尽快预约医院精神心理科或学校心理中心面对面评估。",
        evidenceRef: "SCL90-SpecialistReferral",
      }
    ),
    questionOptions: [
      { focus: "核心因子核实", question: "在本次得分偏高的几个维度中，哪一类困扰最近对你的学习或生活影响最直接？" },
      { focus: "起病与诱因", question: "这些身心不适大概是从什么时候开始变明显的，近期是否经历了压力事件？" },
      { focus: "睡眠与躯体", question: "最近一周的入睡、早醒、食欲以及身体乏力情况总体怎么样？" },
      { focus: "安全与支持", question: "当情绪或身体非常难受时，身边有哪些人可以及时联系并给你支持？" },
      { focus: "既往求助", question: "之前有没有就类似感受和家人、老师或专业医生沟通过？" },
    ],
    riskFocusByRisk: {
      NONE: ["综合症状水平总体平稳"],
      LOW: ["个别维度存在轻度症状波动"],
      MEDIUM: ["综合筛查达到关注线（因子≥2或总分≥160）", "建议结合高分因子展开初访"],
      HIGH: ["综合症状负荷明显偏高（存在因子≥3）", "建议尽快开展面对面专业评估"],
      CRITICAL: ["SCL-90 触发安全危机拦截", "立即启动校园危机处置流程"],
    },
    referralCriteria: [
      "SCL-90 第 15 题 ≥ 2 强制进入危机处置（试运行保守安全门槛，正式上线前须由临床负责人复核）；若存在任一因子均分 ≥ 3 或总分显著偏高，建议尽快安排医院精神心理科进一步专业评估。",
    ],
  },
  "IPIP-50": {
    stateOptionsByRisk: {
      NONE: [
        "本次大五人格评估属于非临床性格倾向描绘，五个维度的高低倾向均无绝对优劣，重在帮助你理解自身的行为偏好与能量节奏。",
        "大五人格画像反映了你在开放性、尽责性、外倾性、宜人性与神经质上的习惯风格，可作为学业规划、人际协作与自我觉察的参考。",
      ],
      LOW: [
        "本次大五人格评估属于非临床性格倾向描绘，可结合各维度高低分布认识自己的优势风格与压力偏好。",
      ],
      MEDIUM: [
        "本次大五人格评估属于非临床性格倾向描绘，可结合各维度高低分布认识自己的优势风格与压力偏好。",
      ],
      HIGH: [
        "本次大五人格评估属于非临床性格倾向描绘，可结合各维度高低分布认识自己的优势风格与压力偏好。",
      ],
      CRITICAL: [
        "本次大五人格评估属于非临床性格倾向描绘，不用于临床风险判断。",
      ],
    },
    adviceOptionsByRisk: buildFiveTierAdvice(
      [
        {
          action: "结合得分较高的性格维度，梳理你在学习、团队合作与独处中最容易发挥优势的场景。",
          evidenceRef: "BigFive-StrengthsReflection",
        },
        {
          action: "留意不同倾向对应的能量消耗点（如高外倾需要互动充能、低外倾需要独处恢复），合理安排日程节奏。",
          evidenceRef: "BigFive-EnergyPacing",
        },
        {
          action: "若情绪敏感度（神经质）倾向偏高，可配合日常呼吸放松与压力日记，将敏感转化为细腻的自我觉察。",
          evidenceRef: "BigFive-EmotionalSelfAwareness",
        },
      ],
      {
        action: "将五维倾向视作动态的行为偏好而非固定标签，在不同生活阶段保持开放探索。",
        evidenceRef: "BigFive-GrowthMindset",
      },
      {
        action: "人格维度本身不代表临床问题；若近期伴随明显情绪困扰，可额外选用情绪筛查量表了解状态。",
        evidenceRef: "BigFive-NonClinicalBoundary",
      }
    ),
    questionOptions: [
      { focus: "优势发挥", question: "对照这份五维性格倾向，你觉得哪一两个特点平时最能帮到你的学习或生活？" },
      { focus: "环境匹配", question: "在日常社交、小组合作或独处时，怎样的节奏最让你感到自在和有能量？" },
      { focus: "压力反应", question: "面对高压或变化较大的情境时，你通常会如何应对，哪些地方觉得最消耗自己？" },
      { focus: "人际互动", question: "在和家人、朋友或同学相处中，你更看重哪些沟通方式与边界？" },
    ],
    riskFocusByRisk: {
      NONE: ["非临床人格特质倾向画像（不作临床风险定级）"],
      LOW: ["非临床人格特质倾向画像（不作临床风险定级）"],
      MEDIUM: ["非临床人格特质倾向画像（不作临床风险定级）"],
      HIGH: ["非临床人格特质倾向画像（不作临床风险定级）"],
      CRITICAL: ["非临床人格特质倾向画像（不作临床风险定级）"],
    },
    referralCriteria: [
      "IPIP-50 为非临床人格特质工具，不作为临床转介依据；仅当访谈中发现叠加情绪或适应危机时再启动专业支持。",
    ],
  },
  CBI: {
    stateOptionsByRisk: {
      NONE: [
        "近期在个人、学业/工作及人际三个维度均未见明显倦怠耗竭，精力储备总体较为平稳。",
        "当前身心能量状态良好，保持劳逸结合有助于持续维持稳定效率。",
      ],
      LOW: [
        "近期存在轻度精力疲惫感，尚未达到倦怠关注线（50 分），建议适当留意日常休息与恢复节奏。",
        "部分维度的持续投入已带来轻度疲劳，及早补充休息可避免耗竭进一步累积。",
      ],
      MEDIUM: [
        "本次评估提示至少一个维度达到倦怠倾向线（≥50 分），说明长期负荷已对身心能量产生明显消耗。",
        "当前倦怠体验值得认真对待，建议重新审视任务边界、休息恢复时间与人际消耗来源。",
      ],
      HIGH: [
        "本次评估提示高度倦怠耗竭（≥75 分），身心能量处于显著透支状态，建议尽快减负并与信任的老师、亲友或专业人员沟通。",
        "当前耗竭程度较高，单靠硬撑往往难以缓解，优先安排阶段性恢复与外部支持十分重要。",
      ],
      CRITICAL: [
        "当前倦怠负荷极高，请优先暂停非必要消耗并尽快寻求专业心理或医疗支持。",
      ],
    },
    adviceOptionsByRisk: buildFiveTierAdvice(
      [
        {
          action: "区分“必须完成”与“可暂缓”的事项，本周主动削减 1 至 2 项低优先级消耗任务。",
          evidenceRef: "CBI-WorkloadBoundary",
        },
        {
          action: "每天预留至少 30 分钟完全脱离学习/工作与社交消息的“无任务恢复时段”。",
          evidenceRef: "OccupationalHealth-RecoveryDetachment",
        },
        {
          action: "与老师、同学或家人坦诚沟通当前超负荷部分，尝试寻求合理分工或阶段调整。",
          evidenceRef: "Burnout-SocialSupport",
        },
      ],
      {
        action: "观察一天中最易感到精疲力竭的时段，在两个高强度任务之间插入 10 分钟离开屏幕的微休息。",
        evidenceRef: "Burnout-MicroRecovery",
      },
      {
        action: "鉴于倦怠维度达到高度区间，建议尽快与心理老师或专业人员面谈，排查伴随的睡眠或情绪消耗。",
        evidenceRef: "Burnout-ProfessionalSupport",
      }
    ),
    questionOptions: [
      { focus: "消耗来源", question: "在个人疲惫、学业/工作压力和人际应对这三个方面，最近哪一块最让你觉得被掏空？" },
      { focus: "恢复效果", question: "周末或放假休息之后，你的精力能恢复过来吗，还是依然觉得累？" },
      { focus: "负荷边界", question: "目前有哪些任务、期待或人际责任，让你觉得自己很难说“不”？" },
      { focus: "支持资源", question: "如果近期要给自己腾出一段喘息空间，哪些人或渠道能够帮上忙？" },
    ],
    riskFocusByRisk: {
      NONE: ["各维度无明显倦怠耗竭"],
      LOW: ["存在轻度精力疲惫感，建议关注恢复节律"],
      MEDIUM: ["倦怠倾向预警（维度≥50）", "重点识别学业/工作或人际消耗源"],
      HIGH: ["高度倦怠耗竭预警（维度≥75）", "建议尽快介入减负与伴随情绪评估"],
      CRITICAL: ["极度倦怠状态，需优先保障休息与安全评估"],
    },
    referralCriteria: [
      "若 CBI 任一维度 ≥ 75 且伴随持续失眠、明显情绪低落或学业/职业功能严重受损，建议安排心理咨询或医院心理科面谈。",
    ],
  },
  "ASRS-v1.1": {
    stateOptionsByRisk: {
      NONE: [
        "本次注意力与执行功能初筛未见明显困扰线索，日常专注与计划组织总体较为平稳。",
        "近半年未显示高频的分心、遗忘或坐立不安体验，保持清晰的任务节奏即可。",
      ],
      LOW: [
        "近期存在轻度注意力分散、拖延启动或健忘体验，尚未达到 WHO 核心筛查阳性线（4 项达标）。",
        "偶发的分心或组织困难往往也与疲劳、睡眠不足或压力有关，可先从环境减噪与作息入手观察。",
      ],
      MEDIUM: [
        "本次初筛达到 WHO 核心关注线（≥4 项达标），提示近期在专注收尾、条理规划或启动执行方面存在较频繁的困扰，建议进一步专业评估。",
        "注意力与执行功能的持续挑战不代表不够努力，通过专业门诊或心理科访谈可帮助厘清原因并获得针对性策略。",
      ],
      HIGH: [
        "本次初筛多项核心注意力与活动过度指标均高频达标，建议尽快前往医院精神心理科或专科门诊进行系统面对面评估。",
        "高频的专注与执行困难可能已明显影响学习或工作效率，及时获取专业评估能帮助你找到更省力的支持方案。",
      ],
      CRITICAL: [
        "本次注意力与执行负荷极高，建议尽快安排医院专科面对面评估。",
      ],
    },
    adviceOptionsByRisk: buildFiveTierAdvice(
      [
        {
          action: "采用外部化工具（纸质清单、倒计时番茄钟、日历提醒）承接记忆与截止时间，减少大脑工作记忆负担。",
          evidenceRef: "CBT-AdultADHD-Externalizing",
        },
        {
          action: "将复杂任务拆解为 15 分钟即可见成果的微小起步动作，开始前先移除手机等高干扰源。",
          evidenceRef: "ExecutiveFunction-TaskChunking",
        },
        {
          action: "若此类注意力困扰从青少年期延续至今且影响多场景功能，建议携带记录前往医院专科进一步评估。",
          evidenceRef: "WHO-ASRS-FollowUp",
        },
      ],
      {
        action: "先排查近期是否存在熬夜、高焦虑或信息过载，连续一周保持规律睡眠并观察专注度变化。",
        evidenceRef: "Attention-SleepScreen",
      },
      {
        action: "建议预约医院精神心理科开展系统的注意力与执行功能面对面评估，切勿仅凭自评自行下结论。",
        evidenceRef: "WHO-ASRS-SpecialistAssessment",
      }
    ),
    questionOptions: [
      { focus: "场景与持续时间", question: "这些容易分心、忘事或拖延的情况，是最近压力大才出现，还是从小/很早就一直存在？" },
      { focus: "功能影响", question: "在听课、阅读、赶截止日期或日常物品管理中，最常卡壳的具体环节是什么？" },
      { focus: "鉴别线索", question: "最近睡眠质量、焦虑感或手机使用习惯，有没有加重难以集中的情况？" },
      { focus: "有效代偿", question: "平时有没有哪些环境、工具或学习方式，能让你明显更容易进入专注状态？" },
    ],
    riskFocusByRisk: {
      NONE: ["注意力与执行功能初筛平稳"],
      LOW: ["轻度注意力分散体验（未达 4 项阳性线）"],
      MEDIUM: ["ASRS 核心筛查阳性（≥4 项达标）", "建议结合发育史与睡眠情绪综合评估"],
      HIGH: ["ASRS 全项高频达标", "建议转介医院精神心理科规范评估"],
      CRITICAL: ["高度注意力与执行功能困扰，建议专科评估"],
    },
    referralCriteria: [
      "ASRS-v1.1 达标项 ≥ 4 且困扰跨越学习、生活等多个场景、持续时间较长时，建议引导前往医院精神心理科进一步评估。",
    ],
  },
  "GPS-9": {
    stateOptionsByRisk: {
      NONE: [
        "本次自评显示日常拖延倾向较低，任务启动与时间推进节奏整体较为顺畅。",
        "当前执行节奏总体稳定，继续保持清晰可控的计划习惯即可。",
      ],
      LOW: [
        "日常存在轻度拖延倾向，在少数缺乏兴趣或步骤模糊的任务上可能偶有延后启动。",
        "轻度拖延往往源于对任务的畏难或完美主义期待，提前拆分第一步通常就能明显改善。",
      ],
      MEDIUM: [
        "本次自评提示中度拖延困扰，临近截止时间的赶工压力可能已在消耗你的精力与情绪。",
        "较频繁的推迟往往与情绪回避有关而非单纯懒惰，温和降低起步门槛有助于打破拖延循环。",
      ],
      HIGH: [
        "本次自评提示高度拖延困扰，持续延后可能已对学业、工作进度及自我评价带来较明显压力，建议结合心理支持梳理背后原因。",
        "当拖延与强烈焦虑、自责交织时，寻求老师、同伴监督或心理咨询的结构化支持往往比独自苛责更有效。",
      ],
      CRITICAL: [
        "当前拖延困扰负荷极高，建议尽快与心理老师或专业支持人员一起梳理情绪与执行障碍。",
      ],
    },
    adviceOptionsByRisk: buildFiveTierAdvice(
      [
        {
          action: "采用“5 分钟起步法”：不要求一次做完，先只打开文档或写下 3 行提纲，降低大脑对开始的抗拒。",
          evidenceRef: "CBT-Procrastination-FiveMinuteRule",
        },
        {
          action: "拖延发生时先觉察当下逃避的情绪（如怕做不好、觉得无聊或不知从何下手），再用微小步骤回应它。",
          evidenceRef: "Sirois-EmotionRegulationProcrastination",
        },
        {
          action: "为重要截止任务设置提前 48 小时的“草稿完成点”，并与信任的同伴约定简短进度打卡。",
          evidenceRef: "ImplementationIntentions-IfThen",
        },
      ],
      {
        action: "每天早上只挑选 1 件最容易被往后推的小事，在精力较好的上午优先完成。",
        evidenceRef: "Procrastination-MorningAnchor",
      },
      {
        action: "若拖延伴随显著自责、焦虑或精力枯竭，建议主动与学校心理老师交流，排查情绪或注意力因素。",
        evidenceRef: "Procrastination-IntegratedSupport",
      }
    ),
    questionOptions: [
      { focus: "拖延触发点", question: "通常在面对哪一类任务（如高难度、怕出错、太枯燥）时，你最容易一拖再拖？" },
      { focus: "情绪体验", question: "在拖延没有动手的这段时间里，你内心的感受主要是放松，还是持续的焦虑和自责？" },
      { focus: "时间后果", question: "拖延最近有没有导致熬夜赶工、错过重要节点或影响与他人的配合？" },
      { focus: "成功经验", question: "回想最近一次按时甚至提前完成任务的情况，当时是什么帮到你顺利启动的？" },
    ],
    riskFocusByRisk: {
      NONE: ["任务执行与时间推进节奏良好"],
      LOW: ["轻度拖延倾向，可优化任务拆解习惯"],
      MEDIUM: ["中度拖延困扰（≥30）", "关注畏难情绪回避与截止期压力"],
      HIGH: ["高度拖延困扰（≥37）", "建议排查伴随的焦虑、倦怠或注意力因素"],
      CRITICAL: ["极度拖延困扰，建议结合情绪支持综合评估"],
    },
    referralCriteria: [
      "若高度拖延长期导致学业/工作功能严重受阻，并伴随明显焦虑、情绪低落或自我否定，建议安排心理辅导或进一步评估。",
    ],
  },
  SPIN: {
    stateOptionsByRisk: {
      NONE: [
        "近一周在社交与公开场合的紧张感处于正常低水平区间，整体社交舒适度较为平稳。",
        "当前未见明显社交焦虑或回避倾向，保持自然的人际互动节奏即可。",
      ],
      LOW: [
        "本次自评达到轻度社交焦虑参考线（≥19 分），在陌生场合、当众发言或面对评价时可能存在轻度紧张与顾虑。",
        "轻度社交紧张非常常见，通过小步练习与减少过度自我审视往往能逐步提升自在感。",
      ],
      MEDIUM: [
        "本次自评处于中度社交焦虑区间（≥31 分），社交中的担忧、回避或脸红心跳等紧张反应已较明显，值得给予温和关注与支持。",
        "持续回避令人紧张的社交场合虽能带来短暂放松，但容易让担忧加深，建议在支持下循序练习。",
      ],
      HIGH: [
        "本次自评提示重度社交焦虑负荷（≥41 分），恐惧、回避或生理不适可能已明显限制日常人际、课堂或公共场合活动，建议寻求专业心理支持。",
        "当前社交压力负荷较高，主动与心理老师或医院心理科专业人员沟通可获得科学系统的脱敏与认知支持。",
      ],
      CRITICAL: [
        "当前社交困扰负荷极高，建议尽快联系学校心理中心或医院心理科获取专业支持。",
      ],
    },
    adviceOptionsByRisk: buildFiveTierAdvice(
      [
        {
          action: "在紧张场合尝试将注意力从“别人怎么看我”转向外界具体细节（如对方的语气、现场话题内容）。",
          evidenceRef: "CBT-SocialAnxiety-AttentionShift",
        },
        {
          action: "设计由易到难的社交小步阶梯（如先向熟人主动打招呼，再尝试小组内发言一次），每次完成后肯定自己的尝试。",
          evidenceRef: "NICE-CG159-GradedExposure",
        },
        {
          action: "察觉心跳加快、出汗等躯体紧张时，放慢呼气节奏并提醒自己这些反应只是暂时的生理警觉，并非失控。",
          evidenceRef: "CBT-SomaticReattribution",
        },
      ],
      {
        action: "社交结束后避免反复回放“自己哪里说错了”，用客观记录 2 件顺利完成的小细节来替代苛责。",
        evidenceRef: "CBT-PostEventProcessing",
      },
      {
        action: "鉴于社交焦虑分值较高，建议主动预约心理咨询师或医院心理科开展结构化认知行为支持。",
        evidenceRef: "NICE-CG159-SpecialistSupport",
      }
    ),
    questionOptions: [
      { focus: "核心恐惧情境", question: "在众多社交场景中（如当众发言、与权威交谈、陌生人聚会），哪几种最让你感到紧张？" },
      { focus: "回避程度", question: "最近有没有因为担心尴尬或被评价，而推掉课程展示、聚会或重要的沟通机会？" },
      { focus: "生理反应", question: "紧张时脸红、出汗、手抖或心跳加快这些身体感觉，哪一项最让你在意？" },
      { focus: "安全感支持", question: "和哪些熟人或处在什么氛围里时，你能相对放松地表达自己？" },
    ],
    riskFocusByRisk: {
      NONE: ["社交舒适度整体正常"],
      LOW: ["轻度社交焦虑倾向（≥19）", "关注评价担忧与轻度回避"],
      MEDIUM: ["中度社交焦虑关注（≥31）", "重点评估社交回避对学习/生活的影响"],
      HIGH: ["重度社交焦虑预警（≥41）", "建议安排系统心理支持或专业评估"],
      CRITICAL: ["极度社交退缩与困扰，建议尽快专业介入"],
    },
    referralCriteria: [
      "SPIN 总分 ≥ 41 或社交回避已导致拒绝上课、无法正常人际沟通或伴随明显抑郁情绪时，建议转介专业心理或医院心理科评估。",
    ],
  },
  "ULS-8": {
    stateOptionsByRisk: {
      NONE: [
        "近期主观孤独感处于较低水平，整体人际联结与陪伴体验较为良好。",
        "当前在人际关系中保有一定的归属感，持续维护真诚互动十分有益。",
      ],
      LOW: [
        "近期存在轻度孤独或疏离体验，偶尔会觉得缺少深度倾诉的对象。",
        "轻度孤单是提醒我们滋养关系的自然信号，尝试一次低压力的主动联系往往能带来暖意。",
      ],
      MEDIUM: [
        "本次自评提示中度孤独困扰，较持续的疏离感或“不被理解感”可能正在消耗你的情绪能量。",
        "感到孤单并不意味着你不值得被连接，在安全可控的范围内逐步建立 1 至 2 段稳定互动有助于缓解隔离感。",
      ],
      HIGH: [
        "本次自评显示高度孤独感，强烈的情感隔离体验可能已对心情和生活动力产生较大影响，建议主动向信任的老师、亲友或心理专业人员倾诉。",
        "长期独自承受疏离感会很辛苦，不必一个人扛着，及时寻求温暖稳定的外部支持非常值得。",
      ],
      CRITICAL: [
        "当前孤独隔离负荷极高，请尽快联系信任的亲友、学校心理老师或专业心理支持热线。",
      ],
    },
    adviceOptionsByRisk: buildFiveTierAdvice(
      [
        {
          action: "挑选 1 位相对熟悉、让你不那么紧张的亲友或同学，本周发出一条简单问候或约一次短时间散步/吃饭。",
          evidenceRef: "SocialConnection-SmallBid",
        },
        {
          action: "优先参与围绕共同兴趣（阅读、运动、社团或志愿活动）的低压力线下小组，借由共同话题自然建立联结。",
          evidenceRef: "Community-InterestBasedBelonging",
        },
        {
          action: "觉察“别人可能不想理我”的自动化猜测，尝试以开放、温和的态度给彼此一次了解的机会。",
          evidenceRef: "CBT-Loneliness-CognitiveReframing",
        },
      ],
      {
        action: "区分“主动享受独处”与“被动感到孤单”，在感到孤单的时段安排一件能带来真实互动感的小事。",
        evidenceRef: "Loneliness-SolitudeAwareness",
      },
      {
        action: "鉴于当前孤独感较强烈，建议主动预约学校心理咨询或信任的师长深谈，并留意是否伴随情绪低落。",
        evidenceRef: "Loneliness-SupportReferral",
      }
    ),
    questionOptions: [
      { focus: "关系现状", question: "最近在身边的人际圈里，是缺少相处的人，还是身边有人却觉得很难真正聊到心里去？" },
      { focus: "变化节点", question: "这种孤单或疏离的感觉是近期换了环境/发生变动后变强的，还是持续了一段时间？" },
      { focus: "联结阻力", question: "当你想找人说说话或寻求陪伴时，通常会是什么顾虑让你犹豫没发消息？" },
      { focus: "潜在支持", question: "过去有哪些关系或集体活动，曾让你体验过被理解、被接纳的感觉？" },
    ],
    riskFocusByRisk: {
      NONE: ["主观人际联结感良好"],
      LOW: ["存在轻度孤独或疏离体验"],
      MEDIUM: ["中度孤独困扰（≥21）", "关注人际归属感缺失与倾诉渠道"],
      HIGH: ["高度孤独感预警（≥26）", "建议重点关注社会退缩与伴随情绪风险"],
      CRITICAL: ["极度情感孤立状态，需立即提供人工关怀支持"],
    },
    referralCriteria: [
      "ULS-8 ≥ 26 且伴随明显社会退缩、情绪低落或无助感时，建议安排心理老师主动关怀访谈并视情转介专业支持。",
    ],
  },
  ERQ: {
    stateOptionsByRisk: {
      NONE: [
        "本次情绪调节习惯评估显示整体调节模式较为均衡，能够以相对健康、灵活的方式应对日常情绪起伏。",
        "当前未见明显过度压抑情绪的倾向，保持良好的情绪觉察与转换视角能力十分可贵。",
      ],
      LOW: [
        "本次评估提示在认知重评运用或情绪表达克制上存在一定习惯偏好，可尝试更灵活地扩展情绪调节方式。",
        "偶发的情绪克制在特定场合有其保护作用，同时也可以在安全的关系里多给自己一点自然表达的空间。",
      ],
      MEDIUM: [
        "本次评估提示表达抑制倾向偏高（≥5.0），长期把感受藏在心里容易增加内在紧绷与情绪积压。",
        "习惯隐忍情绪往往源于顾及他人或害怕失控，练习在安全情境中逐步命名并表达感受有助于减压。",
      ],
      HIGH: [
        "当前情绪调节模式负荷较高，建议在专业心理支持下练习更温和多元的情绪觉察与安全表达方法。",
      ],
      CRITICAL: [
        "当前情绪调节压力极高，建议尽快联系心理老师或专业咨询人员获得面对面支持。",
      ],
    },
    adviceOptionsByRisk: buildFiveTierAdvice(
      [
        {
          action: "情绪波动时，试着用“情绪命名法”写下此刻的感受词（如委屈、挫败、紧张）及背后的真实需求。",
          evidenceRef: "AffectLabeling-Lieberman",
        },
        {
          action: "练习“视角转换三问”：这件事还有别的解释吗？一年后我会怎么看它？如果好朋友遇到，我会怎么安慰他？",
          evidenceRef: "Gross-CognitiveReappraisal",
        },
        {
          action: "每周挑选一个安全可信的对象或私密日记，练习坦诚表达一件微小的真实感受而非全部咽下。",
          evidenceRef: "EmotionRegulation-SafeExpression",
        },
      ],
      {
        action: "留意自己何时倾向于用沉默压抑情绪，先允许自己在独处时通过书写或语音倾诉释放感受。",
        evidenceRef: "EmotionRegulation-FlexibleCoping",
      },
      {
        action: "建议借助心理咨询的安全空间，逐步练习接纳与表达情绪，减少长期隐忍带来的内在消耗。",
        evidenceRef: "EmotionRegulation-CounselingSupport",
      }
    ),
    questionOptions: [
      { focus: "压抑情境", question: "在哪些人面前或什么情境下，你最习惯把难过、生气甚至开心都藏起来不表现？" },
      { focus: "认知弹性", question: "遇到让你不舒服的事情时，你平时会怎样帮自己换个角度想，哪种方式最管用？" },
      { focus: "积压信号", question: "把情绪憋在心里一段时间后，通常会在身体（如闷堵、失眠）或后续小事上表现出来吗？" },
      { focus: "安全表达", question: "目前生活中，有没有哪怕一两个让你觉得可以放心流露真实情绪的人或空间？" },
    ],
    riskFocusByRisk: {
      NONE: ["情绪调节策略总体健康均衡"],
      LOW: ["情绪调节策略存在轻度失衡，可拓展认知重评与自然表达"],
      MEDIUM: ["高表达抑制倾向（≥5.0）", "关注长期情绪积压与隐性心理消耗"],
      HIGH: ["情绪调节负荷较高", "建议提供针对性情绪疏导支持"],
      CRITICAL: ["情绪调节严重受阻，建议尽快专业面谈"],
    },
    referralCriteria: [
      "ERQ 主要用于识别情绪调节策略偏好；若高表达抑制同时伴随明显情绪低落或躯体不适，建议结合情绪量表跟进辅导。",
    ],
  },
  BRS: {
    stateOptionsByRisk: {
      NONE: [
        "本次自评显示你的心理韧性处于正常或良好区间，在经历压力与挫折后具备稳健的恢复弹性。",
        "良好的复原力是宝贵的心理保护资源，继续保持积极的应对节奏与支持联结即可。",
      ],
      LOW: [
        "本次自评显示心理韧性处于中等偏下边缘，遇到连续压力时可能需要多一点缓冲与恢复时间。",
      ],
      MEDIUM: [
        "本次自评显示心理韧性偏低（均分 < 3.00），在面对困难或突发压力后可能需要较长时间才能缓过劲来。",
        "复原力偏弱并非个人缺陷，往往与近期持续高压或支持不足有关，通过建立可控小习惯和外部缓冲可以逐步培养。",
      ],
      HIGH: [
        "本次自评显示心理韧性显著偏低，近期面对挫折时可能容易感到难以招架或耗竭，建议主动寻求身边与专业支持共同缓冲压力。",
        "当内在承压缓冲较薄时，先减少额外自我苛责并主动引入老师、亲友或心理咨询的外部托举尤为重要。",
      ],
      CRITICAL: [
        "当前抗压缓冲极为薄弱，请优先保障身心休息与安全，并尽快联系专业支持人员。",
      ],
    },
    adviceOptionsByRisk: buildFiveTierAdvice(
      [
        {
          action: "回顾过去至少 2 次你曾熬过来的困难时刻，写下当时支撑你度过的具体行动或人际资源。",
          evidenceRef: "Resilience-PastMasteryRecall",
        },
        {
          action: "遭遇挫折时把大压力区分为“我能控制的小步”和“暂时无法改变的部分”，只聚焦前者采取一个微行动。",
          evidenceRef: "APA-Resilience-ControllableFocus",
        },
        {
          action: "提前列出一份包含 3 项低门槛充电活动与 2 位可联系亲友的“压力应急缓冲清单”。",
          evidenceRef: "Resilience-CopingToolkit",
        },
      ],
      {
        action: "在连续高强度日程后主动留出恢复窗口，避免旧压力尚未消化就叠加新负荷。",
        evidenceRef: "Resilience-RecoveryBuffer",
      },
      {
        action: "鉴于当前心理复原力显著偏低，建议主动预约学校心理老师或专业咨询人员，共同增强应对压力的支撑系统。",
        evidenceRef: "Resilience-GuidedSupport",
      }
    ),
    questionOptions: [
      { focus: "恢复周期", question: "最近遇到不顺或挫折时，大概需要多久才能慢慢缓过来，期间最消耗你的是什么？" },
      { focus: "叠加压力", question: "目前是不是有几件压力事件叠在一起，让你觉得缓冲空间特别小？" },
      { focus: "既往经验", question: "以前遇到难熬的阶段时，曾经有哪些做法、习惯或人帮你重新站稳过？" },
      { focus: "外部托举", question: "接下来如果再遇到棘手的事情，你希望身边的人以什么方式支持你？" },
    ],
    riskFocusByRisk: {
      NONE: ["心理韧性与逆境复原力良好（保护因素）"],
      LOW: ["心理韧性略偏边缘，建议增强压力缓冲"],
      MEDIUM: ["心理韧性偏低（<3.00）", "关注受挫后恢复周期偏长与压力累积"],
      HIGH: ["心理韧性显著偏低", "建议重点关注抗压缓冲与伴随情绪风险"],
      CRITICAL: ["抗压资源极度枯竭，需立即人工关怀介入"],
    },
    referralCriteria: [
      "BRS 均分显著偏低且近期正经历重大学业、家庭或人际应激事件时，建议安排心理老师持续关怀跟进。",
    ],
  },
  "ECR-12": {
    stateOptionsByRisk: {
      NONE: [
        "本次亲密关系依恋评估显示依恋焦虑与依恋回避均处于相对安全平稳区间，在重要关系中具备较好的信任感与亲近弹性。",
        "相对安全的依恋底色有助于在关系中既保持独立边界，又能在需要时放心寻求支持。",
      ],
      LOW: [
        "本次评估提示在依恋焦虑或依恋回避维度存在轻度波动，在关系面临不确定或冲突时可能偶有不安或退缩倾向。",
        "了解自己在关系中的敏感点，有助于在波动出现时用坦诚沟通替代猜测或疏离。",
      ],
      MEDIUM: [
        "本次评估提示依恋焦虑或依恋回避倾向偏高，可能在亲密互动中较常出现担心失去联结，或难以放心展露脆弱的体验。",
        "依恋模式是过往关系经验塑造的保护习惯，具备后天可塑性，觉察与练习安全沟通能逐步增强关系中的踏实感。",
      ],
      HIGH: [
        "本次评估提示依恋维度负荷显著偏高，亲密关系中的高度警觉、患得患失或深度回避可能已带来较明显的情感消耗，建议寻求心理咨询支持。",
        "在专业且稳定的咨询关系中探索自身的安全感与边界模式，往往能帮助你更温和地建立安心的亲密联结。",
      ],
      CRITICAL: [
        "当前亲密关系情感消耗极高，请优先照顾好自身情绪安全，并尽快联系专业心理人员支持。",
      ],
    },
    adviceOptionsByRisk: buildFiveTierAdvice(
      [
        {
          action: "在关系中感到不安或想逃避时，先暂停 10 分钟深呼吸，区分“眼前发生的事实”与“脑海中担心的推演”。",
          evidenceRef: "Attachment-PauseAndMentalize",
        },
        {
          action: "练习使用“我感到……我希望……”的温和表达句式，清晰说出对回应或独处空间的真实需求。",
          evidenceRef: "EFT-SecureCommunication",
        },
        {
          action: "在亲密关系之外同时维护多元的个人兴趣与友谊支持，让自我价值感拥有多根稳固支柱。",
          evidenceRef: "Attachment-EarnedSecurity",
        },
      ],
      {
        action: "观察自己在关系变近或产生分歧时的第一反应，用好奇而非自责的态度记录这一模式。",
        evidenceRef: "Attachment-SelfObservation",
      },
      {
        action: "鉴于依恋焦虑或回避体验较强烈，建议与心理咨询师共同梳理关系模式并练习建立安全感。",
        evidenceRef: "EFT-ProfessionalSupport",
      }
    ),
    questionOptions: [
      { focus: "关系困扰", question: "在重要关系中，最近最让你感到心累的是担心对方不够在乎，还是觉得靠太近会有压力？" },
      { focus: "冲突应对", question: "当和重要的人出现误解、冷场或分歧时，你通常会怎么做，事后感受如何？" },
      { focus: "求助与敞开", question: "难过或脆弱的时候，向亲近的人开口求助对你来说是容易的，还是会有很多顾虑？" },
      { focus: "安全感来源", question: "什么样的互动方式或边界约定，最能让你在一段关系里感到踏实和被尊重？" },
    ],
    riskFocusByRisk: {
      NONE: ["亲密关系依恋模式相对安全"],
      LOW: ["亲密关系依恋存在轻度波动"],
      MEDIUM: ["依恋焦虑或依恋回避倾向偏高", "关注关系中的安全感与边界沟通"],
      HIGH: ["依恋维度负荷显著偏高", "建议关注关系冲突引发的情绪困扰并给予咨询支持"],
      CRITICAL: ["关系应激负荷极高，需优先关注情绪稳定与安全"],
    },
    referralCriteria: [
      "ECR-12 反映关系依恋模式；若高焦虑/高回避伴随近期失恋、关系剧烈冲突或明显情绪失衡，建议及时安排心理访谈支持。",
    ],
  },
  "OCI-R": {
    stateOptionsByRisk: {
      NONE: [
        "过去一个月内强迫相关念头或重复行为困扰处于正常低水平区间，未对日常生活造成明显负担。",
        "当前各强迫因子得分总体平稳，保持轻松有度的生活习惯即可。",
      ],
      LOW: [
        "近期存在轻度重复检查、追求整齐或脑海盘旋念头等体验，尚未达到筛查临界值（21 分）。",
        "压力较大时偶尔出现多确认一两次的习惯较常见，减少过度紧绷通常有助于缓解。",
      ],
      MEDIUM: [
        "本次自评达到强迫症状筛查临界值（≥21 分），重复侵入的念头或反复检查、清洗、排序等行为可能已占用较多时间与心力，建议进一步专业评估。",
        "强迫困扰越是试图强行压制念头，往往越容易反复；借助专业心理人员指导能更科学地缓解这种循环。",
      ],
      HIGH: [
        "本次自评显示强迫相关症状负荷较高，重复思虑或仪式化行为可能已对日常效率与情绪造成显著影响，建议尽快联系医院精神心理科或专业咨询人员评估。",
        "面对高频且消耗精力的强迫困扰，及时寻求规范的面对面专业评估与心理支持是最稳妥的选择。",
      ],
      CRITICAL: [
        "当前强迫相关困扰负荷极高，请尽快联系医院精神心理科或专业心理团队获得支持。",
      ],
    },
    adviceOptionsByRisk: buildFiveTierAdvice(
      [
        {
          action: "当令人不安的念头闪过时，尝试把它贴上“这只是一个路过的想法”的标签，不急于争辩或立刻执行安抚动作。",
          evidenceRef: "CBT-OCD-CognitiveDefusion",
        },
        {
          action: "挑选一个日常重复动作（如多次检查门锁或反复洗手），尝试将确认次数温和减少 1 次，或延迟 3 分钟再决定。",
          evidenceRef: "NICE-CG31-GradualERPPrinciple",
        },
        {
          action: "记录本周耗时最多的 1 至 2 类强迫困扰情境，带着记录向专业心理或医院心理科人员咨询。",
          evidenceRef: "OCIR-ClinicalFollowUp",
        },
      ],
      {
        action: "留意强迫习惯是否在焦虑或疲劳时明显加重，优先通过放松训练降低整体紧张基线。",
        evidenceRef: "OCD-StressBaseline",
      },
      {
        action: "鉴于 OCI-R 得分明显高于临界值，建议尽快预约医院精神心理科开展规范面对面评估与支持。",
        evidenceRef: "NICE-CG31-SpecialistReferral",
      }
    ),
    questionOptions: [
      { focus: "核心困扰因子", question: "在清洗、检查、排序、反复念头这些方面，最近哪一种最耗费你的时间和精力？" },
      { focus: "每日耗时", question: "这些反复思考或确认的行为，每天大概会占用你多少时间，有没有耽误休息或学习？" },
      { focus: "回避与安抚", question: "如果尝试不去做那次反复确认或清洗，你当下最担心的事情是什么？" },
      { focus: "支持意愿", question: "之前有没有和家人或专业人员聊起过这些让你困扰的念头或习惯？" },
    ],
    riskFocusByRisk: {
      NONE: ["强迫相关症状负荷处于正常低水平"],
      LOW: ["存在轻度强迫习惯倾向（未达 21 分临界）"],
      MEDIUM: ["强迫症状筛查阳性（≥21）", "关注高分因子耗时与心理消耗"],
      HIGH: ["强迫症状负荷较高（≥36）", "建议尽快转介医院精神心理科专业评估"],
      CRITICAL: ["极高强迫困扰负荷，建议尽快安排专业评估"],
    },
    referralCriteria: [
      "OCI-R 总分 ≥ 21 且重复念头或行为每天占用明显时间、影响正常学习生活时，建议转介医院精神心理科开展规范评估。",
    ],
  },
  MDQ: {
    stateOptionsByRisk: {
      NONE: [
        "本次心境波动初筛未见明显情绪异常高涨集群线索，既往情绪与精力节律总体较为平稳。",
        "当前未触发 MDQ 初筛关注规则，继续保持规律睡眠与稳定作息即可。",
      ],
      LOW: [
        "本次自评记录了少量情绪高涨或精力波动体验，未满足 MDQ 阳性初筛条件，日常保持规律作息并留意情绪起伏即可。",
        "阶段性精力旺盛在生活中也会出现，若未伴随共发冲动或明显功能影响，一般持续观察即可。",
      ],
      MEDIUM: [
        "本次自评勾选项数较多（核心条目 ≥ 7 项），但未完全同时满足共发与中重度功能影响三条件，建议持续观察睡眠与情绪节律，必要时咨询专业医生。",
        "若你同时存在明显的情绪低落期与精力高涨期交替体验，带好记录与专业人员沟通会更有帮助。",
      ],
      HIGH: [
        "本次 MDQ 初筛同时满足核心条目、同周期共发及功能影响三项阳性参考条件，强烈建议尽快前往医院精神心理科进行面对面专业评估。",
        "需要说明的是，MDQ 仅为初筛工具而不能替代面诊；及早由精神科专业医生当面核实情绪波动史，能帮助你获得最稳妥的指导。",
      ],
      CRITICAL: [
        "当前心境波动与安全风险较高，请尽快联系信任的家人、老师或医院精神心理科开展面对面评估。",
      ],
    },
    adviceOptionsByRisk: buildFiveTierAdvice(
      [
        {
          action: "连续 2 至 4 周简明记录每日睡眠时长、精力高低与情绪起伏（情绪节律日记），为专业面谈提供清晰参考。",
          evidenceRef: "IPSRT-MoodSleepCharting",
        },
        {
          action: "高度重视规律睡眠与固定起床时间，尽量避免通宵熬夜、过量咖啡因或饮酒等易打乱节律的因素。",
          evidenceRef: "NICE-CG185-RhythmStability",
        },
        {
          action: "如果出现明显睡眠需求骤减却精力亢奋、思维奔逸或冲动决策，及时请信任的亲友协助陪伴并就医评估。",
          evidenceRef: "MDQ-PsychiatricFollowUp",
        },
      ],
      {
        action: "保持规律的睡眠与作息边界，观察情绪高涨体验是否与特定压力事件或作息紊乱相关。",
        evidenceRef: "MoodHygiene-SleepAnchor",
      },
      {
        action: "鉴于本次满足 MDQ 阳性初筛条件，强烈建议尽快预约医院精神心理科进行系统面对面评估，切勿自行判断。",
        evidenceRef: "NICE-CG185-SpecialistReferral",
      }
    ),
    questionOptions: [
      { focus: "发作时长与共发", question: "回想你精力特别旺盛或异常烦躁的那段时期，那些表现大概持续了几天，是同时出现的吗？" },
      { focus: "睡眠与精力", question: "在那些时期里，睡眠明显变少之后第二天是否依然觉得完全不困、精力用不完？" },
      { focus: "交替波动", question: "除了精力偏高或易怒的阶段外，你有没有经历过持续的情绪低落、提不起劲的时期？" },
      { focus: "功能与安全", question: "那些情绪或精力剧烈波动的时期，有没有导致过冲动决定、人际冲突或学习生活受阻？" },
      { focus: "家族与就医史", question: "之前有没有就情绪起伏较大去医院心理科了解过，家人对此是否知情并能陪同评估？" },
    ],
    riskFocusByRisk: {
      NONE: ["未见明显双相谱系初筛线索"],
      LOW: ["存在少量情绪波动体验（初筛阴性）"],
      MEDIUM: ["MDQ 核心条目 ≥ 7 项（未完全满足阳性三条件）", "建议关注睡眠节律与双向波动史"],
      HIGH: ["MDQ 双相初筛阳性（同时满足三条件）", "强烈建议引导前往医院精神科面对面评估"],
      CRITICAL: ["高度情绪波动安全风险，建议立即协同家长/老师转介精神心理科"],
    },
    referralCriteria: [
      "MDQ 同时满足核心条目 ≥ 7、同周期共发及功能影响 ≥ 中度（阳性初筛）时，严禁代替医疗判断，应及时建议并协助前往医院精神心理科面对面专业评估。",
    ],
  },
  ASQ: {
    stateOptionsByRisk: {
      NONE: [
        "本次安全风险快筛五项均选择否，当前未见急迫安全线索；需要说明的是，这仅反映填写当下的状态，情绪与压力会随生活变化波动。",
        "如日后在学业、人际或家庭压力下感到明显无助、痛苦或难以独自承受，仍请第一时间向信任的亲友、学校心理老师或 12356 心理援助热线求助。",
      ],
      LOW: [
        "当前状态需审慎核实，如存在任何令你难受的念头，请及时向信任的老师、家人或专业人员开口。",
      ],
      MEDIUM: [
        "当前安全筛查提示需要及时关注，请尽快与学校心理老师、监护人或专业机构当面沟通。",
      ],
      HIGH: [
        "当前存在重要安全线索，请立即联系学校心理中心、监护人或专业医疗机构开展当面安全核实。",
      ],
      CRITICAL: [
        "已触发安全危机拦截，请立即拨打 12356 心理援助热线或联系身边可信任的成年人与专业机构。",
      ],
    },
    adviceOptionsByRisk: buildFiveTierAdvice(
      [
        {
          action: "提前在手机备忘录里写下两位可信任的联系人与学校心理中心预约方式，确保情绪低落时能顺手找到人倾诉。",
          evidenceRef: "NIMH-ASQ-SafetyContacts",
        },
        {
          action: "日常留意自己的情绪承压信号，当连续数日感到委屈、透支或孤立时，不等到难以承受就主动与可信任的人聊一聊。",
          evidenceRef: "Safety-EarlySupport",
        },
        {
          action: "任何时候只要出现伤害自己或不想活下去的念头，请立即停下手头事务，联系监护人、心理老师或拨打 12356 心理援助热线。",
          evidenceRef: "Crisis-Hotline-12356",
        },
      ],
      {
        action: "保持与信任亲友或师长的日常联系，把寻求支持当作照顾自己的一种常规方式。",
        evidenceRef: "Campus-ProtectiveConnection",
      },
      {
        action: "请立即联系学校心理老师、监护人或医院精神心理科开展面对面安全评估，紧急情况请拨打 120 或 12356。",
        evidenceRef: "NIMH-ASQ-ImmediateEscalation",
      }
    ),
    questionOptions: [
      { focus: "近期承压", question: "这段时间学习、人际或家里有没有让你觉得特别难熬、扛不住的事情？" },
      { focus: "情绪波动", question: "当心情一下子跌到很低的时候，你通常会怎么度过那段时间？" },
      { focus: "安全网确认", question: "如果哪天觉得特别难受、不想一个人待着，你最先愿意联系谁？" },
    ],
    riskFocusByRisk: {
      NONE: ["本次 ASQ 五项均选否（仅代表作答当下，仍需保持常态化情绪关注）"],
      LOW: ["需核实近期情绪承压与支持渠道"],
      MEDIUM: ["存在安全关注线索，建议尽快当面核实"],
      HIGH: ["高安全优先级，须立即人工面谈评估"],
      CRITICAL: ["ASQ 阳性触发危机硬拦截（试运行零漏报口径），须立即执行应急处置与安全核实"],
    },
    referralCriteria: [
      "试运行保守零漏报口径下，ASQ 第 1–5 题任一题选“是”即触发危机硬拦截，须立即启动校园危机核实、监护人沟通及必要时的医院精神心理科急诊转介（正式上线前可由临床负责人按 NIMH ASQ 路径细化分级处置 SOP）。",
    ],
  },
  "SAS-SV": {
    stateOptionsByRisk: {
      NONE: [
        "从本次智能手机使用自评来看，你对手机时长与使用场合的掌控整体较为平稳，暂未明显干扰学习与作息。",
        "当前数字使用节奏处于相对可控区间，继续保持专注时段与睡前的屏幕边界即可。",
      ],
      LOW: [
        "本次自评提示你的手机使用频率或时长略偏高，在学习专注或睡前放松时段可能偶尔被消息与短视频拉走注意力。",
        "这属于校园中很常见的轻度数字习惯牵引，趁早建立几个简单的物理隔离习惯通常就能明显改善。",
      ],
      MEDIUM: [
        "本次自评落在手机过度使用关注区间，提示刷屏时长、频繁查看消息或离手焦躁可能已开始影响专注力、手颈舒适度或作息节律。",
        "很多时候频繁刷手机背后连着减压、逃避任务或害怕错过社交信息，温和梳理背后的需求比单纯责怪自己更有效。",
      ],
      HIGH: [
        "本次自评显示手机使用负荷较高，可能已对日常学习计划、睡眠恢复及离手时的情绪平稳带来较为集中的困扰，建议尽快与心理老师共同制定循序渐进的减负方案。",
        "面对高强度屏幕依赖，单靠硬扛意志力往往容易反复，借助环境调整与身边人的支持会更稳妥。",
      ],
      CRITICAL: [
        "当前数字使用负荷与情绪压力较高，建议尽快联系学校心理老师或专业人员开展面对面支持。",
      ],
    },
    adviceOptionsByRisk: buildFiveTierAdvice(
      [
        {
          action: "先挑一个最容易执行的场景做十分钟尝试：学习或写作业前将手机调为静音并放到伸手够不到的桌角或包里。",
          evidenceRef: "DigitalWellbeing-FrictionDesign",
        },
        {
          action: "未来两周关闭非必要应用小红点与推送提醒，并设定睡前三十分钟将手机放在床边以外的位置充电。",
          evidenceRef: "CBT-HabitReplacement",
        },
        {
          action: "在习惯无意识解锁手机的时段，预先准备一件轻松的线下替代活动（如拉伸、听音乐、下楼散步或与室友聊天）。",
          evidenceRef: "Behavioral-Substitution",
        },
      ],
      {
        action: "保持学习专注时段与睡前的屏幕边界，定期留意手机使用是否悄悄挤占了睡眠与线下交流。",
        evidenceRef: "DigitalHygiene-Maintenance",
      },
      {
        action: "鉴于本次手机使用负荷较高且可能伴随明显作息或情绪困扰，建议尽快预约学校心理老师开展一对一行为与情绪减压访谈。",
        evidenceRef: "Campus-BehavioralSupport",
      }
    ),
    questionOptions: [
      { focus: "使用场景", question: "通常在一天中的哪些时段或心情状态下，最容易忍不住一直刷手机停不下来？" },
      { focus: "功能影响", question: "长时间看手机最近有没有影响到入睡时间、白天上课专注度或者颈肩手腕的舒适感？" },
      { focus: "情绪功能", question: "刷手机对你来说，更多是在放松解压、打发无聊，还是为了暂时躲开眼前的学习或人际压力？" },
      { focus: "调整意愿", question: "如果先只调整一个最让你困扰的使用时段（比如睡前或晚自习），你觉得哪种做法最容易坚持？" },
    ],
    riskFocusByRisk: {
      NONE: ["手机使用总体可控"],
      LOW: ["手机使用轻度偏多，可留意睡前与学习边界"],
      MEDIUM: ["达手机过度使用关注区间（31–40 分）", "建议关注专注力、作息与情绪回避线索"],
      HIGH: ["手机过度使用负荷较高（≥ 41 分）", "建议尽快面谈评估睡眠、学业功能及伴随情绪困扰"],
      CRITICAL: ["高度行为失控与伴随压力风险，建议尽快安排心理支持"],
    },
    referralCriteria: [
      "SAS-SV 达 41 分及以上且长期熬夜刷屏导致明显昼夜颠倒、逃课、严重情绪焦躁或亲子剧烈冲突时，建议由学校心理中心联动监护人评估是否需要医院心理科专业介入。",
    ],
  },
  SCOFF: {
    stateOptionsByRisk: {
      NONE: [
        "本次进食体验快筛未见明显困扰线索，日常继续尊重身体的自然饥饱信号、保持规律温和的三餐节奏即可。",
        "当前未呈现集中的饮食失控或进食焦虑线索，保持对身体的友善与规律作息有助于维持良好精力。",
      ],
      LOW: [
        "本次自评记录了一项进食相关顾虑，未达快筛阳性线，提示近期在压力或情绪波动下可能偶尔对饮食状态比较在意。",
        "值得温和留意这种顾虑是否与近期学业压力、情绪紧绷或外界评价有关，无需苛责自己的身体感受。",
      ],
      MEDIUM: [
        "本次自评达到进食困扰初筛阳性参考线，提示近期关于进食控制、身体感受或饮食念头已带来值得认真照顾的心理负担。",
        "进食困扰往往与情绪压力、追求完美或寻求掌控感紧密相连，尽早与温和、专业的心理老师或医生聊一聊能获得安全无评判的支持。",
      ],
      HIGH: [
        "本次自评显示进食相关困扰较为集中且负荷较高，可能正在消耗你大量心力并牵动身体健康，建议尽快联系学校心理中心、监护人或医院心理科/临床营养科开展面对面专业评估。",
        "请记住，这些困扰并不是意志力薄弱或外貌问题，值得被认真、温和地理解和专业照顾，不必独自承受。",
      ],
      CRITICAL: [
        "当前进食与躯体健康风险较高，请尽快联系监护人、学校心理老师或医院专科进行面对面专业评估。",
      ],
    },
    adviceOptionsByRisk: buildFiveTierAdvice(
      [
        {
          action: "今天先给自己留出十分钟安静吃饭的时间，远离手机评价信息，只温和感受温热食物带来的身体安稳感，不评判自己。",
          evidenceRef: "MindfulEating-NonJudgmental",
        },
        {
          action: "未来两周尝试维持大致固定的三餐时段，避免长时间空腹引发的身体透支与情绪紧绷，并记录情绪波动与进食念头的关联。",
          evidenceRef: "NICE-NG69-RegularEating",
        },
        {
          action: "有意识减少刷到引发身材焦虑或苛刻外貌比较的内容，把注意力转回身体活力、睡眠休息与让你感到自在的日常活动。",
          evidenceRef: "BodyNeutrality-MediaLiteracy",
        },
      ],
      {
        action: "继续保持规律温和的三餐节律，尊重身体的自然饥饱需求，远离苛刻的外貌比较。",
        evidenceRef: "HealthyRelationshipWithFood",
      },
      {
        action: "鉴于本次进食困扰负荷较高，建议尽快联系学校心理中心、监护人或医院精神心理科与临床营养科开展专业评估，切勿拖延。",
        evidenceRef: "NICE-NG69-PromptSpecialistAssessment",
      }
    ),
    questionOptions: [
      { focus: "进食节律与感受", question: "最近这段时间的三餐规律吗，围绕吃饭这件事有没有让你觉得压力特别大或很耗神？" },
      { focus: "情绪与压力联动", question: "当学业压力变大或者情绪不好时，你在饮食习惯或对身体的感受上有没有出现明显变化？" },
      { focus: "躯体健康信号", question: "近期有没有出现头晕乏力、怕冷、胃部不适或精力明显下降等身体发出的疲惫信号？" },
      { focus: "支持与求助", question: "如果希望温和地改善和食物、身体之间的关系，你是否愿意和信任的家人或专业医生一起沟通？" },
    ],
    riskFocusByRisk: {
      NONE: ["未见明显进食困扰快筛线索"],
      LOW: ["存在单项进食顾虑体验（未达阳性线）"],
      MEDIUM: ["SCOFF 达初筛阳性参考线（2 分）", "建议温和核实饮食规律、情绪压力与身体感受（严禁外貌评判）"],
      HIGH: ["SCOFF 显著进食困扰风险（≥ 3 分）", "须尽快核实躯体健康状况并联动监护人评估医院专科转介"],
      CRITICAL: ["严重进食与躯体安全风险，须立即启动医疗与监护人联动评估"],
    },
    referralCriteria: [
      "SCOFF 总分 ≥ 2 且持续存在刻意催吐、明显体重骤降、长期拒食、暴食失控感或伴随头晕心悸等躯体虚弱表现时，严禁外貌批评，应尽快沟通监护人转介医院精神心理科及临床营养科联合评估。",
    ],
  },
};

/**
 * 生成教师端作答效度解读文本（严格不含禁用词）
 */
export function buildValidityInterpretation(evaluation: EngineEvaluation): string {
  if (evaluation.validityFlags.length === 0) {
    return "作答完整、耗时合理且未见连续直线勾选，本次作答过程效度基本可信。";
  }

  const parts: string[] = [];
  if (evaluation.validityFlags.includes("INCOMPLETE")) {
    parts.push(
      `存在未答题目（已完成 ${evaluation.answeredCount}/${evaluation.itemCount} 题）`
    );
  }
  if (evaluation.validityFlags.includes("TOO_FAST")) {
    parts.push("整体作答耗时偏短，可能存在未充分审题情况");
  }
  if (evaluation.validityFlags.includes("STRAIGHT_LINING")) {
    parts.push("作答呈现高比例单一选项重复，可能存在机械勾选倾向");
  }

  return `本次作答存在效度复核提示（${parts.join("；")}），建议会谈时结合真实状态核实，且效度疑点不能抵消已有风险提示。`;
}
