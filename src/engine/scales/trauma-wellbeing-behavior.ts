import type { ScaleDefinition, ScaleOption } from "../types";

const OPT_0_4_PCL5: readonly ScaleOption[] = [
  { value: 0, label: "完全没有" },
  { value: 1, label: "有一点" },
  { value: 2, label: "中等程度" },
  { value: 3, label: "相当严重" },
  { value: 4, label: "极其严重" },
];

const OPT_0_3_AGREE: readonly ScaleOption[] = [
  { value: 0, label: "非常不同意" },
  { value: 1, label: "不同意" },
  { value: 2, label: "同意" },
  { value: 3, label: "非常同意" },
];

const OPT_1_7_AGREE: readonly ScaleOption[] = [
  { value: 1, label: "非常不同意" },
  { value: 2, label: "不同意" },
  { value: 3, label: "略微不同意" },
  { value: 4, label: "中立" },
  { value: 5, label: "略微同意" },
  { value: 6, label: "同意" },
  { value: 7, label: "非常同意" },
];

const OPT_0_5_WHO5: readonly ScaleOption[] = [
  { value: 0, label: "从未如此" },
  { value: 1, label: "偶尔如此" },
  { value: 2, label: "少于一半时间" },
  { value: 3, label: "超过一半时间" },
  { value: 4, label: "大部分时间" },
  { value: 5, label: "所有时间" },
];

const OPT_0_4_AUDIT_FREQ: readonly ScaleOption[] = [
  { value: 0, label: "从不" },
  { value: 1, label: "每月 1 次或更少" },
  { value: 2, label: "每月 2–4 次" },
  { value: 3, label: "每周 2–3 次" },
  { value: 4, label: "每周 4 次及以上" },
];

const OPT_0_4_AUDIT_QTY: readonly ScaleOption[] = [
  { value: 0, label: "1–2 个标准杯" },
  { value: 1, label: "3–4 个标准杯" },
  { value: 2, label: "5–6 个标准杯" },
  { value: 3, label: "7–9 个标准杯" },
  { value: 4, label: "10 个标准杯及以上" },
];

const OPT_0_4_AUDIT_EVENT: readonly ScaleOption[] = [
  { value: 0, label: "从不" },
  { value: 1, label: "少于每月 1 次" },
  { value: 2, label: "每月 1 次" },
  { value: 3, label: "每周 1 次" },
  { value: 4, label: "几乎每天" },
];

const OPT_0_2_4_AUDIT_SPECIAL: readonly ScaleOption[] = [
  { value: 0, label: "没有" },
  { value: 2, label: "有，但不是在过去一年内" },
  { value: 4, label: "有，就在过去一年内" },
];

export const PCL5_SCALE: ScaleDefinition = {
  code: "PCL-5",
  name: "创伤后应激障碍检查表-5",
  shortName: "PCL-5 创伤应激",
  category: "SLEEP_TRAUMA",
  description: "评估经历重大负性或创伤事件后过去一个月内的侵入、回避、负性认知心境与高警觉反应。",
  timeframePrompt: "请回忆过去 1 个月内，与某次令人非常痛苦的经历相关的以下困扰程度：",
  itemCount: 20,
  hasTotalScore: true,
  totalAggregation: "sum",
  cutoffNote: "总分 0–80，临界值 ≥ 31；并依据 DSM-5 簇规则评估 B(1-5)≥1项、C(6-7)≥1项、D(8-14)≥2项、E(15-20)≥2项（单题≥2分为阳性）。",
  defaultOptions: OPT_0_4_PCL5,
  items: [
    { index: 1, prompt: "反复、令人痛苦且不受控制地回想起那次压力经历", subscaleKey: "clusterB" },
    { index: 2, prompt: "反复做与那次经历相关的令人痛苦的梦", subscaleKey: "clusterB" },
    { index: 3, prompt: "突然觉得或表现得好像那次经历正在再次发生", subscaleKey: "clusterB" },
    { index: 4, prompt: "当某些事物让你想起那次经历时，感到非常难过或痛苦", subscaleKey: "clusterB" },
    { index: 5, prompt: "当想起那次经历时出现强烈的身体反应（如心跳加速、呼吸困难、出汗）", subscaleKey: "clusterB" },
    { index: 6, prompt: "刻意回避与那次经历相关的记忆、想法或感受", subscaleKey: "clusterC" },
    { index: 7, prompt: "刻意回避会让你想起那次经历的人、地点、对话、活动或物品", subscaleKey: "clusterC" },
    { index: 8, prompt: "难以记起那次经历中的重要部分", subscaleKey: "clusterD" },
    { index: 9, prompt: "对自己、他人或世界抱有强烈的负面看法（如觉得没有人可信或世界完全危险）", subscaleKey: "clusterD" },
    { index: 10, prompt: "就那次经历或其后果过度责怪自己或他人", subscaleKey: "clusterD" },
    { index: 11, prompt: "持续存在强烈的负面情绪（如恐惧、愤怒、内疚或羞耻）", subscaleKey: "clusterD" },
    { index: 12, prompt: "对过去喜欢的活动明显失去兴趣", subscaleKey: "clusterD" },
    { index: 13, prompt: "觉得与他人疏离、格格不入或被隔绝", subscaleKey: "clusterD" },
    { index: 14, prompt: "很难体验到积极情绪（如难以感到快乐或亲近感）", subscaleKey: "clusterD" },
    { index: 15, prompt: "容易暴躁、发脾气或表现出攻击性行为", subscaleKey: "clusterE" },
    { index: 16, prompt: "做出过多冒险或可能伤害自己的行为", subscaleKey: "clusterE" },
    { index: 17, prompt: "时刻处于高度戒备、提防或警惕状态", subscaleKey: "clusterE" },
    { index: 18, prompt: "容易受到惊吓或神经紧绷", subscaleKey: "clusterE" },
    { index: 19, prompt: "难以集中注意力", subscaleKey: "clusterE" },
    { index: 20, prompt: "入睡困难或难以维持安稳睡眠", subscaleKey: "clusterE" },
  ],
  subscales: [
    { key: "clusterB", name: "B 簇：侵入性症状", itemIndices: [1, 2, 3, 4, 5], aggregation: "sum" },
    { key: "clusterC", name: "C 簇：回避症状", itemIndices: [6, 7], aggregation: "sum" },
    { key: "clusterD", name: "D 簇：认知与心境负性改变", itemIndices: [8, 9, 10, 11, 12, 13, 14], aggregation: "sum" },
    { key: "clusterE", name: "E 簇：警觉性与反应性改变", itemIndices: [15, 16, 17, 18, 19, 20], aggregation: "sum" },
  ],
  bands: [
    { min: 0, max: 15, label: "无明显创伤应激反应", riskLevel: "NONE", summary: "创伤相关困扰水平较低。" },
    { min: 16, max: 30, label: "轻度应激反应", riskLevel: "LOW", summary: "存在部分应激症状，可结合情绪支持持续观察。" },
    { min: 31, max: 44, label: "创伤应激筛查阳性（临界 ≥31）", riskLevel: "MEDIUM", summary: "达到 PCL-5 筛查临界值，建议进一步专业评估。" },
    { min: 45, max: 80, label: "高度创伤应激风险", riskLevel: "HIGH", summary: "应激症状负荷显著，建议尽快安排创伤知情心理支持。" },
  ],
};

export const RSES_SCALE: ScaleDefinition = {
  code: "RSES",
  name: "罗森伯格自尊量表-10",
  shortName: "RSES 自尊评估",
  category: "WELLBEING_SUPPORT",
  description: "评估个体对自我价值的整体积极或消极态度，包含 5 道反向计分题。",
  timeframePrompt: "请根据你平时的真实感受，选择对以下每句话的赞同程度：",
  itemCount: 10,
  hasTotalScore: true,
  totalAggregation: "sum",
  reverseBase: 3,
  isPositiveScale: true,
  cutoffNote: "总分 0–30；第 2、5、6、8、9 题反向计分（3 - 原始分）；经验低自尊临界为 < 15 分。",
  defaultOptions: OPT_0_3_AGREE,
  items: [
    { index: 1, prompt: "总体而言，我对自己是满意的" },
    { index: 2, prompt: "有时候我觉得自己一无是处", reverse: true },
    { index: 3, prompt: "我觉得自己拥有不少好的品质" },
    { index: 4, prompt: "我能够像大多数人一样把事情做好" },
    { index: 5, prompt: "我觉得自己没有什么值得骄傲的地方", reverse: true },
    { index: 6, prompt: "有时候我确实觉得自己很没用", reverse: true },
    { index: 7, prompt: "我觉得自己是有价值的人，至少和别人不相上下" },
    { index: 8, prompt: "我希望自己能更加尊重自己", reverse: true },
    { index: 9, prompt: "总的来说，我倾向于认为自己是一个失败者", reverse: true },
    { index: 10, prompt: "我对自己持积极的态度" },
  ],
  bands: [
    { min: 0, max: 9, label: "显著低自尊", riskLevel: "HIGH", summary: "自我价值感明显偏低，建议给予持续支持与正向反馈。" },
    { min: 10, max: 14, label: "低自尊（<15）", riskLevel: "MEDIUM", summary: "低于经验自尊临界值（15 分），建议关注自我认同与情绪支持。" },
    { min: 15, max: 24, label: "正常自尊水平", riskLevel: "NONE", summary: "自我评价处于稳定健康的正常区间。" },
    { min: 25, max: 30, label: "高自尊水平", riskLevel: "NONE", summary: "具备较为稳固积极的自我价值感。" },
  ],
};

export const MSPSS_SCALE: ScaleDefinition = {
  code: "MSPSS",
  name: "领悟社会支持量表-12",
  shortName: "MSPSS 社会支持",
  category: "WELLBEING_SUPPORT",
  description: "从重要他人、家庭与朋友三个来源评估主观感知到的社会支持资源（以均分计）。",
  timeframePrompt: "请根据你当前的实际生活体验，选择对以下每句话的同意程度（1=非常不同意，7=非常同意）：",
  itemCount: 12,
  hasTotalScore: true,
  totalAggregation: "mean",
  isPositiveScale: true,
  cutoffNote: "计算重要他人[1,2,5,10]、家庭[3,4,8,11]、朋友[6,7,9,12]三个维度均分及总均分（1–7）；总均分 < 3.0 为低支持。",
  defaultOptions: OPT_1_7_AGREE,
  items: [
    { index: 1, prompt: "在我需要帮助时，身边有一位特别的人会出现在我身旁", subscaleKey: "significantOther" },
    { index: 2, prompt: "我有一位特别的人，可以与他/她分享我的喜怒哀乐", subscaleKey: "significantOther" },
    { index: 3, prompt: "我的家人真心尽力地帮助我", subscaleKey: "family" },
    { index: 4, prompt: "我能从家人那里获得所需的情感支持与安慰", subscaleKey: "family" },
    { index: 5, prompt: "我有一位特别的人，是我真正感到安心的依靠", subscaleKey: "significantOther" },
    { index: 6, prompt: "我的朋友真心尽力地帮助我", subscaleKey: "friends" },
    { index: 7, prompt: "当事情不顺时，我可以依靠我的朋友", subscaleKey: "friends" },
    { index: 8, prompt: "我可以和家人敞开心扉谈论自己的困扰", subscaleKey: "family" },
    { index: 9, prompt: "我有朋友可以一起分享快乐与忧愁", subscaleKey: "friends" },
    { index: 10, prompt: "在我生活中有一位特别的人非常在意我的感受", subscaleKey: "significantOther" },
    { index: 11, prompt: "在我需要做决定时，家人愿意协助我", subscaleKey: "family" },
    { index: 12, prompt: "我可以和朋友谈论我遇到的问题", subscaleKey: "friends" },
  ],
  subscales: [
    { key: "significantOther", name: "重要他人支持", itemIndices: [1, 2, 5, 10], aggregation: "mean" },
    { key: "family", name: "家庭支持", itemIndices: [3, 4, 8, 11], aggregation: "mean" },
    { key: "friends", name: "朋友支持", itemIndices: [6, 7, 9, 12], aggregation: "mean" },
  ],
  bands: [
    { min: 1, max: 2.9999, label: "低社会支持", riskLevel: "MEDIUM", summary: "主观感知到的外部支持较薄弱，建议加强家校与同伴联结。" },
    { min: 3, max: 5.0999, label: "中等社会支持", riskLevel: "LOW", summary: "具备一定的社会支持网络，可在薄弱维度进一步拓展。" },
    { min: 5.1, max: 7, label: "高社会支持", riskLevel: "NONE", summary: "主观感知到的社会支持较为充分，是良好的心理保护因素。" },
  ],
};

export const WHO5_SCALE: ScaleDefinition = {
  code: "WHO-5",
  name: "世界卫生组织五项身心健康指标",
  shortName: "WHO-5 身心健康",
  category: "WELLBEING_SUPPORT",
  description: "以正向表述快速评估过去两周的主观心理幸福感与精力状态，原始分乘以 4 得 0–100 百分制分。",
  timeframePrompt: "请回忆过去 2 周内，以下积极感受出现的频率：",
  itemCount: 5,
  hasTotalScore: true,
  totalAggregation: "sum",
  totalMultiplier: 4,
  isPositiveScale: true,
  cutoffNote: "原始分 0–25，乘以 4 换算为 0–100 分；< 50 分提示主观幸福感偏低，≤ 28 分建议进一步筛查情绪风险。",
  defaultOptions: OPT_0_5_WHO5,
  items: [
    { index: 1, prompt: "我感到心情愉快、精神舒畅" },
    { index: 2, prompt: "我感到平静和放松" },
    { index: 3, prompt: "我感到精力充沛、充满活力" },
    { index: 4, prompt: "我醒来时觉得神清气爽、休息充分" },
    { index: 5, prompt: "我的日常生活中充满了让我感兴趣的事情" },
  ],
  bands: [
    { min: 0, max: 28, label: "主观幸福感显著偏低", riskLevel: "HIGH", summary: "得分 ≤ 28 分，建议进一步开展抑郁情绪筛查与心理支持。" },
    { min: 29, max: 49, label: "主观幸福感偏低（<50）", riskLevel: "MEDIUM", summary: "低于 50 分参考线，提示近期心理活力不足，建议重点关注。" },
    { min: 50, max: 100, label: "主观幸福感良好", riskLevel: "NONE", summary: "近两周整体情绪活力与积极体验良好。" },
  ],
};

export const SWLS_SCALE: ScaleDefinition = {
  code: "SWLS",
  name: "生活满意度量表-5",
  shortName: "SWLS 生活满意",
  category: "WELLBEING_SUPPORT",
  description: "评估个体对当前整体生活状态的认知性满意程度，按经典 7 档满意度区间解读。",
  timeframePrompt: "请根据你目前对整体生活的看法，选择对以下描述的同意程度（1=非常不同意，7=非常同意）：",
  itemCount: 5,
  hasTotalScore: true,
  totalAggregation: "sum",
  isPositiveScale: true,
  cutoffNote: "总分 5–35，划分为 7 档生活满意度区间（5–9 非常不满意 至 31–35 非常满意）。",
  defaultOptions: OPT_1_7_AGREE,
  items: [
    { index: 1, prompt: "在大多数方面，我的生活都接近我的理想状态" },
    { index: 2, prompt: "我的生活条件非常不错" },
    { index: 3, prompt: "我对自己的生活感到满意" },
    { index: 4, prompt: "到目前为止，我已经得到了生活中想要的重要东西" },
    { index: 5, prompt: "如果人生可以重来，我几乎不会改变什么" },
  ],
  bands: [
    { min: 5, max: 9, label: "非常不满意", riskLevel: "HIGH", summary: "当前对整体生活满意度极低，建议尽快关注情绪与现实压力。" },
    { min: 10, max: 14, label: "不满意", riskLevel: "MEDIUM", summary: "对当前生活存在明显不满，建议梳理核心困扰并寻求支持。" },
    { min: 15, max: 19, label: "略微不满意", riskLevel: "LOW", summary: "生活满意度略低于中性水平，仍有改善空间。" },
    { min: 20, max: 20, label: "中性", riskLevel: "LOW", summary: "处于生活满意度中间分界点。" },
    { min: 21, max: 25, label: "略微满意", riskLevel: "NONE", summary: "对当前生活总体偏满意。" },
    { min: 26, max: 30, label: "满意", riskLevel: "NONE", summary: "生活满意度良好。" },
    { min: 31, max: 35, label: "非常满意", riskLevel: "NONE", summary: "对当前生活高度满意。" },
  ],
};

export const AUDIT_SCALE: ScaleDefinition = {
  code: "AUDIT",
  name: "酒精使用障碍识别测试-10",
  shortName: "AUDIT 饮酒风险",
  category: "SUBSTANCE",
  description: "世界卫生组织开发的饮酒行为风险筛查量表，覆盖饮酒量/频率、依赖线索与有害后果。",
  timeframePrompt: "请根据你过去 1 年内的实际饮酒情况作答（不饮酒请按对应 0 分选项作答）：",
  itemCount: 10,
  hasTotalScore: true,
  totalAggregation: "sum",
  cutoffNote: "总分 0–40；第 1–8 题为 0–4 分，第 9–10 题仅取 0/2/4 分；≥ 8 分提示有害饮酒，≥ 20 分提示疑似酒精依赖。",
  defaultOptions: OPT_0_4_AUDIT_EVENT,
  items: [
    { index: 1, prompt: "你多久喝一次含酒精的饮品？", options: OPT_0_4_AUDIT_FREQ, subscaleKey: "consumption" },
    { index: 2, prompt: "在平时喝酒的日子里，你一般会喝多少个标准杯？", options: OPT_0_4_AUDIT_QTY, subscaleKey: "consumption" },
    { index: 3, prompt: "你多久会出现一次喝 6 个标准杯或以上的情况？", options: OPT_0_4_AUDIT_EVENT, subscaleKey: "consumption" },
    { index: 4, prompt: "过去一年中，你多久会出现一旦开始喝酒就停不下来的情况？", options: OPT_0_4_AUDIT_EVENT, subscaleKey: "dependence" },
    { index: 5, prompt: "过去一年中，你多久会因为喝酒而没能完成原本该做的事情？", options: OPT_0_4_AUDIT_EVENT, subscaleKey: "dependence" },
    { index: 6, prompt: "过去一年中，你多久会在前一天大量饮酒后，第二天早上需要再喝一杯提神？", options: OPT_0_4_AUDIT_EVENT, subscaleKey: "dependence" },
    { index: 7, prompt: "过去一年中，你多久会在喝酒后感到内疚或后悔？", options: OPT_0_4_AUDIT_EVENT, subscaleKey: "harm" },
    { index: 8, prompt: "过去一年中，你多久会因为喝酒而记不起前一天晚上发生的事情？", options: OPT_0_4_AUDIT_EVENT, subscaleKey: "harm" },
    {
      index: 9,
      prompt: "你或他人是否曾因为你喝酒而受伤？",
      options: OPT_0_2_4_AUDIT_SPECIAL,
      subscaleKey: "harm",
    },
    {
      index: 10,
      prompt: "亲戚、朋友、医生或其他专业人员是否曾对你的饮酒表示担忧，或建议你减少饮酒？",
      options: OPT_0_2_4_AUDIT_SPECIAL,
      subscaleKey: "harm",
    },
  ],
  subscales: [
    { key: "consumption", name: "饮酒量与频率", itemIndices: [1, 2, 3], aggregation: "sum" },
    { key: "dependence", name: "依赖线索", itemIndices: [4, 5, 6], aggregation: "sum" },
    { key: "harm", name: "饮酒相关损害", itemIndices: [7, 8, 9, 10], aggregation: "sum" },
  ],
  bands: [
    { min: 0, max: 7, label: "低风险饮酒", riskLevel: "NONE", summary: "当前饮酒风险较低。" },
    { min: 8, max: 15, label: "有害/危险饮酒（≥8）", riskLevel: "MEDIUM", summary: "达到有害饮酒临界值（≥8），建议减少饮酒并进行健康指导。" },
    { min: 16, max: 19, label: "高度有害饮酒", riskLevel: "HIGH", summary: "饮酒风险较高，建议接受有针对性的行为干预与随访。" },
    { min: 20, max: 40, label: "疑似酒精依赖（≥20）", riskLevel: "HIGH", summary: "达到疑似依赖临界值（≥20），强烈建议尽快转介专业医学评估。" },
  ],
};
