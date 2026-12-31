import type { ScaleDefinition, ScaleOption, ScoreBand } from "../types";

const OPT_0_4_OCIR: readonly ScaleOption[] = [
  { value: 0, label: "完全没有" },
  { value: 1, label: "有一点" },
  { value: 2, label: "中等程度" },
  { value: 3, label: "相当严重" },
  { value: 4, label: "极其严重" },
];

const OCIR_FACTOR_BANDS: readonly ScoreBand[] = [
  { min: 0, max: 3, label: "低水平", riskLevel: "NONE", summary: "该强迫症状因子处于低水平范围。" },
  { min: 4, max: 6, label: "轻度偏高", riskLevel: "LOW", summary: "该因子存在一定程度的重复念头或行为困扰。" },
  { min: 7, max: 9, label: "中度偏高", riskLevel: "MEDIUM", summary: "该因子困扰较明显，建议关注日常耗时与心理负荷。" },
  { min: 10, max: 12, label: "明显偏高", riskLevel: "HIGH", summary: "该因子症状困扰突出，建议专业心理评估。" },
];

const OPT_YES_NO: readonly ScaleOption[] = [
  { value: 0, label: "否" },
  { value: 1, label: "是" },
];

const OPT_MDQ_IMPAIRMENT: readonly ScaleOption[] = [
  { value: 0, label: "没有问题" },
  { value: 1, label: "轻微问题" },
  { value: 2, label: "中度问题" },
  { value: 3, label: "严重问题" },
];

export const OCIR_SCALE: ScaleDefinition = {
  code: "OCI-R",
  name: "强迫症状量表修订版（OCI-R）",
  shortName: "OCI-R 强迫筛查",
  category: "COMPREHENSIVE_CLINICAL",
  description:
    "从清洗、强迫思维、囤积、排序、检查与抵消 6 个因子评估过去一个月内的强迫相关困扰程度。",
  timeframePrompt: "请回忆过去 1 个月内，以下经历对你造成痛苦或困扰的程度：",
  itemCount: 18,
  hasTotalScore: true,
  totalAggregation: "sum",
  cutoffNote: "总分 0–72，涵盖 6 个因子（每因子 3 题，0–12 分）；临床推荐筛查临界值为总分 ≥ 21。",
  licenseNotice: "公开学术免许可版本（Foa 等 2002，可用于非商业临床科研与心理健康筛查）。",
  defaultOptions: OPT_0_4_OCIR,
  items: [
    { index: 1, prompt: "我攒了太多东西，多到妨碍了日常活动空间", subscaleKey: "hoarding" },
    { index: 2, prompt: "我对门锁、开关或物品的检查次数远远超过必要程度", subscaleKey: "checking" },
    { index: 3, prompt: "物品如果没有摆放得井井有条，我会感到非常心烦", subscaleKey: "ordering" },
    { index: 4, prompt: "在做事时，我有一种非要不停数数不可的冲动", subscaleKey: "neutralizing" },
    { index: 5, prompt: "知道某件东西被陌生人或特定人碰过之后，我很难再去触碰它", subscaleKey: "washing" },
    { index: 6, prompt: "我发现很难控制自己脑海中反复冒出的想法", subscaleKey: "obsessing" },
    { index: 7, prompt: "我经常收集一些自己其实并不需要的物品", subscaleKey: "hoarding" },
    { index: 8, prompt: "我会反复检查门窗、煤气或抽屉是否关好", subscaleKey: "checking" },
    { index: 9, prompt: "如果别人打乱了我摆放东西的方式，我会感到非常不安", subscaleKey: "ordering" },
    { index: 10, prompt: "我觉得自己必须反复默念某些特定的数字", subscaleKey: "neutralizing" },
    { index: 11, prompt: "有时我仅仅因为觉得自己沾染了污垢，就不得不反复清洗自己", subscaleKey: "washing" },
    { index: 12, prompt: "那些违背我意愿、令人不快的念头反复闯入脑海，让我非常苦恼", subscaleKey: "obsessing" },
    { index: 13, prompt: "我不敢扔东西，总怕以后有一天会用得上", subscaleKey: "hoarding" },
    { index: 14, prompt: "关掉水龙头、电灯开关或拔掉插头后，我还会反复回去确认", subscaleKey: "checking" },
    { index: 15, prompt: "我需要身边的物品严格按照某种特定顺序排列", subscaleKey: "ordering" },
    { index: 16, prompt: "我觉得数字有“吉利”和“不吉利”之分，会影响我的日常决定", subscaleKey: "neutralizing" },
    { index: 17, prompt: "我洗手的频率过高，或者每次洗手的时间过长", subscaleKey: "washing" },
    { index: 18, prompt: "我经常冒出一些令人厌恶的念头，且很难把它们从脑海里赶走", subscaleKey: "obsessing" },
  ],
  subscales: [
    { key: "washing", name: "清洗", itemIndices: [5, 11, 17], aggregation: "sum", bands: OCIR_FACTOR_BANDS },
    { key: "obsessing", name: "强迫思维", itemIndices: [6, 12, 18], aggregation: "sum", bands: OCIR_FACTOR_BANDS },
    { key: "hoarding", name: "囤积", itemIndices: [1, 7, 13], aggregation: "sum", bands: OCIR_FACTOR_BANDS },
    { key: "ordering", name: "排序", itemIndices: [3, 9, 15], aggregation: "sum", bands: OCIR_FACTOR_BANDS },
    { key: "checking", name: "检查", itemIndices: [2, 8, 14], aggregation: "sum", bands: OCIR_FACTOR_BANDS },
    { key: "neutralizing", name: "抵消", itemIndices: [4, 10, 16], aggregation: "sum", bands: OCIR_FACTOR_BANDS },
  ],
  bands: [
    { min: 0, max: 13, label: "无明显强迫困扰", riskLevel: "NONE", summary: "总体强迫症状负荷处于正常低水平范围。" },
    { min: 14, max: 20, label: "轻度强迫倾向", riskLevel: "LOW", summary: "存在一定强迫习惯或重复思虑，尚未达到筛查临界值（21 分）。" },
    { min: 21, max: 35, label: "强迫症状筛查阳性（≥21）", riskLevel: "MEDIUM", summary: "达到 OCI-R 推荐临界值（≥21），建议进一步专业心理评估。" },
    { min: 36, max: 72, label: "强迫症状负荷较高", riskLevel: "HIGH", summary: "强迫念头或仪式化行为困扰显著，建议尽快联系心理科或专业门诊。" },
  ],
};

export const MDQ_SCALE: ScaleDefinition = {
  code: "MDQ",
  name: "心境障碍问卷（MDQ 双相初筛）",
  shortName: "MDQ 双相初筛",
  category: "COMPREHENSIVE_CLINICAL",
  description:
    "由 13 道核心情绪高涨体验是非题，加共发时间项与功能影响项组成的双相谱系初筛工具（仅作初筛，不可替代精神科面诊）。",
  timeframePrompt: "请回忆你以往的人生经历中，是否曾有过一段“和平时很不一样”的时期，出现过以下体验：",
  itemCount: 15,
  hasTotalScore: true,
  totalAggregation: "sum",
  cutoffNote:
    "经典阳性三条件：第 1–13 题选“是” ≥ 7 项 + 第 14 题共发为“是” + 第 15 题功能影响为“中度或严重问题”；同时满足建议精神科面诊评估。",
  licenseNotice: "公开科研与临床初筛参考版本（Hirschfeld 等 2000，非医疗诊断，仅用于初筛转介参考）。",
  defaultOptions: OPT_YES_NO,
  items: [
    { index: 1, prompt: "你是否曾觉得自己精力极其充沛或极度亢奋，以至于别人觉得你和平时判若两人，或者让你惹上麻烦？", subscaleKey: "coreSymptoms" },
    { index: 2, prompt: "你是否曾变得异常烦躁易怒，以至于对别人大喊大叫，或主动引发争执、冲突？", subscaleKey: "coreSymptoms" },
    { index: 3, prompt: "你是否曾感到比平时自信得多，甚至觉得自己无所不能？", subscaleKey: "coreSymptoms" },
    { index: 4, prompt: "你是否曾比平时睡得少得多，却依然觉得精力旺盛、并不困倦？", subscaleKey: "coreSymptoms" },
    { index: 5, prompt: "你是否曾比平时话多得多，或者说话语速明显变快、停不下来？", subscaleKey: "coreSymptoms" },
    { index: 6, prompt: "你是否曾觉得脑子里的想法飞速奔涌，怎么也停不下来？", subscaleKey: "coreSymptoms" },
    { index: 7, prompt: "你是否曾极易被周围事物分散注意力，很难专注于当前正在做的事？", subscaleKey: "coreSymptoms" },
    { index: 8, prompt: "你是否曾拥有远超平时的精力和体力？", subscaleKey: "coreSymptoms" },
    { index: 9, prompt: "你是否曾比平时活跃得多，同时着手去做大量事情？", subscaleKey: "coreSymptoms" },
    { index: 10, prompt: "你是否曾比平时明显更爱社交或外向，例如半夜兴致勃勃地联系朋友？", subscaleKey: "coreSymptoms" },
    { index: 11, prompt: "你是否曾对亲密或感官刺激的兴趣比平时明显增强？", subscaleKey: "coreSymptoms" },
    { index: 12, prompt: "你是否曾做出一些平时不会做的冲动、夸张或高风险行为？", subscaleKey: "coreSymptoms" },
    { index: 13, prompt: "你是否曾出现过过度花钱、冲动消费，进而给自己或家人带来困扰？", subscaleKey: "coreSymptoms" },
    {
      index: 14,
      prompt: "【共发确认】如果你在以上第 1–13 题中选了多项“是”，其中是否有几项曾在同一段时期内同时出现？",
      options: OPT_YES_NO,
      subscaleKey: "coOccurrence",
    },
    {
      index: 15,
      prompt: "【功能影响】上述这些情况曾对你的学习、工作、人际、财务或日常生活造成过多大程度的影响？",
      options: OPT_MDQ_IMPAIRMENT,
      subscaleKey: "impairment",
    },
  ],
  bands: [
    { min: 0, max: 3, label: "未见明显双相初筛线索", riskLevel: "NONE", summary: "核心情绪高涨体验条目较少，未触发初筛预警。" },
    { min: 4, max: 6, label: "少量情绪波动体验", riskLevel: "LOW", summary: "存在少量精力或情绪起伏体验，未达 MDQ 阳性初筛标准。" },
    { min: 7, max: 13, label: "多项情绪高涨体验（待结合共发与功能评估）", riskLevel: "MEDIUM", summary: "核心条目 ≥ 7 项，需结合共发时间与功能影响综合判断。" },
  ],
};
