import type { ScaleDefinition, ScaleOption, ScoreBand } from "../types";

const OPT_1_5_ACCURACY: readonly ScaleOption[] = [
  { value: 1, label: "非常不符合" },
  { value: 2, label: "比较不符合" },
  { value: 3, label: "一般 / 中立" },
  { value: 4, label: "比较符合" },
  { value: 5, label: "非常符合" },
];

const OPT_1_5_AGREE: readonly ScaleOption[] = [
  { value: 1, label: "非常不同意" },
  { value: 2, label: "不同意" },
  { value: 3, label: "中立" },
  { value: 4, label: "同意" },
  { value: 5, label: "非常同意" },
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

/**
 * 大五人格非临床倾向定位区间（严禁打临床风险标签，统一 riskLevel: "NONE"）
 */
const IPIP_TRAIT_BANDS: readonly ScoreBand[] = [
  { min: 1, max: 2.4999, label: "低倾向", riskLevel: "NONE", summary: "该人格特质处于偏低倾向区间（非临床评估）。" },
  { min: 2.5, max: 3.5, label: "中等倾向", riskLevel: "NONE", summary: "该人格特质处于均衡中间倾向区间（非临床评估）。" },
  { min: 3.5001, max: 5, label: "高倾向", riskLevel: "NONE", summary: "该人格特质处于较高倾向区间（非临床评估）。" },
];

export const IPIP50_SCALE: ScaleDefinition = {
  code: "IPIP-50",
  name: "国际人格题库大五人格量表（IPIP-50）",
  shortName: "IPIP-50 大五人格",
  category: "PERSONALITY_RESILIENCE",
  description:
    "基于公有领域国际人格题库，从开放性、尽责性、外倾性、宜人性与神经质 5 个维度描绘个人性格倾向（非临床评估，不作临床风险定级）。",
  timeframePrompt: "请根据你平时大多数时候的真实表现，判断以下描述与你的符合程度：",
  itemCount: 50,
  hasTotalScore: false,
  totalAggregation: "none",
  reverseBase: 6,
  isNonClinical: true,
  cutoffNote:
    "5 维度各 10 题均分（1–5），含 18 道标准反向计分题（6 - 原始分）；仅输出低/中/高人格倾向定位，不打临床风险标签。",
  licenseNotice: "国际人格题库公有领域版本（IPIP Public Domain，Goldberg 开源授权，可免费使用）。",
  defaultOptions: OPT_1_5_ACCURACY,
  items: [
    // 1-10
    { index: 1, prompt: "在聚会或社交场合中，我通常是活跃气氛的人", subscaleKey: "extraversion" },
    { index: 2, prompt: "我不太关心别人正在经历的事情", subscaleKey: "agreeableness", reverse: true },
    { index: 3, prompt: "我总是提前做好准备", subscaleKey: "conscientiousness" },
    { index: 4, prompt: "我很容易感到有压力", subscaleKey: "neuroticism" },
    { index: 5, prompt: "我的词汇量比较丰富，表达细腻", subscaleKey: "openness" },
    { index: 6, prompt: "平时我话不多", subscaleKey: "extraversion", reverse: true },
    { index: 7, prompt: "我对身边的人充满兴趣和好奇", subscaleKey: "agreeableness" },
    { index: 8, prompt: "我常常把自己的东西随手乱放", subscaleKey: "conscientiousness", reverse: true },
    { index: 9, prompt: "大多数时候我都能保持放松和平静", subscaleKey: "neuroticism", reverse: true },
    { index: 10, prompt: "我觉得理解抽象概念比较吃力", subscaleKey: "openness", reverse: true },
    // 11-20
    { index: 11, prompt: "和别人相处在一起时，我感到很自在", subscaleKey: "extraversion" },
    { index: 12, prompt: "我有时会说出冒犯或刺伤别人的话", subscaleKey: "agreeableness", reverse: true },
    { index: 13, prompt: "我做事非常注重细节", subscaleKey: "conscientiousness" },
    { index: 14, prompt: "我常常为各种事情感到担忧", subscaleKey: "neuroticism" },
    { index: 15, prompt: "我拥有生动而丰富的想象力", subscaleKey: "openness" },
    { index: 16, prompt: "在人群中我更习惯待在幕后保持低调", subscaleKey: "extraversion", reverse: true },
    { index: 17, prompt: "我能够深切体谅并共情他人的感受", subscaleKey: "agreeableness" },
    { index: 18, prompt: "我有时会把事情弄得一团糟", subscaleKey: "conscientiousness", reverse: true },
    { index: 19, prompt: "我很少感到情绪低落或沮丧", subscaleKey: "neuroticism", reverse: true },
    { index: 20, prompt: "我对抽象或理论性的想法不太感兴趣", subscaleKey: "openness", reverse: true },
    // 21-30
    { index: 21, prompt: "我经常主动开启与他人的对话", subscaleKey: "extraversion" },
    { index: 22, prompt: "我对别人的困难或烦恼不太感兴趣", subscaleKey: "agreeableness", reverse: true },
    { index: 23, prompt: "遇到琐碎事务时，我会立刻着手完成", subscaleKey: "conscientiousness" },
    { index: 24, prompt: "我很容易变得心烦意乱", subscaleKey: "neuroticism" },
    { index: 25, prompt: "我常常能想到很棒的新点子", subscaleKey: "openness" },
    { index: 26, prompt: "在聊天时我常常觉得没什么可说的", subscaleKey: "extraversion", reverse: true },
    { index: 27, prompt: "我心肠比较软，容易被触动", subscaleKey: "agreeableness" },
    { index: 28, prompt: "我经常忘记把用完的东西放回原位", subscaleKey: "conscientiousness", reverse: true },
    { index: 29, prompt: "遇到挫折时，我很容易情绪失落", subscaleKey: "neuroticism" },
    { index: 30, prompt: "我觉得自己缺乏丰富的想象力", subscaleKey: "openness", reverse: true },
    // 31-40
    { index: 31, prompt: "在聚会上我会和很多不同的人交谈", subscaleKey: "extraversion" },
    { index: 32, prompt: "我其实并不太真正关注别人", subscaleKey: "agreeableness", reverse: true },
    { index: 33, prompt: "我喜欢生活和工作环境井然有序", subscaleKey: "conscientiousness" },
    { index: 34, prompt: "我的情绪起伏比较大", subscaleKey: "neuroticism" },
    { index: 35, prompt: "我理解新事物和新观点的速度很快", subscaleKey: "openness" },
    { index: 36, prompt: "我不喜欢吸引他人的注意力", subscaleKey: "extraversion", reverse: true },
    { index: 37, prompt: "我愿意专门抽出时间去帮助别人", subscaleKey: "agreeableness" },
    { index: 38, prompt: "有时我会逃避本应承担的责任或任务", subscaleKey: "conscientiousness", reverse: true },
    { index: 39, prompt: "我的心情在一天之中容易频繁变化", subscaleKey: "neuroticism" },
    { index: 40, prompt: "我喜欢运用准确或富有表现力的词句", subscaleKey: "openness" },
    // 41-50
    { index: 41, prompt: "我不介意成为众人关注的焦点", subscaleKey: "extraversion" },
    { index: 42, prompt: "我能够敏锐地感受到他人的情绪状态", subscaleKey: "agreeableness" },
    { index: 43, prompt: "我习惯制定并遵循清晰的计划表", subscaleKey: "conscientiousness" },
    { index: 44, prompt: "我比较容易烦躁或发脾气", subscaleKey: "neuroticism" },
    { index: 45, prompt: "我喜欢花时间深入反思各种事物", subscaleKey: "openness" },
    { index: 46, prompt: "在陌生人面前我会表现得很安静", subscaleKey: "extraversion", reverse: true },
    { index: 47, prompt: "我善于营造氛围，让身边的人感到轻松自在", subscaleKey: "agreeableness" },
    { index: 48, prompt: "我在学习或工作中做事一丝不苟", subscaleKey: "conscientiousness" },
    { index: 49, prompt: "我经常会感到心情沉重或低落", subscaleKey: "neuroticism" },
    { index: 50, prompt: "我的脑海中总是充满各种创意和想法", subscaleKey: "openness" },
  ],
  subscales: [
    {
      key: "openness",
      name: "开放性",
      itemIndices: [5, 10, 15, 20, 25, 30, 35, 40, 45, 50],
      aggregation: "mean",
      bands: IPIP_TRAIT_BANDS,
    },
    {
      key: "conscientiousness",
      name: "尽责性",
      itemIndices: [3, 8, 13, 18, 23, 28, 33, 38, 43, 48],
      aggregation: "mean",
      bands: IPIP_TRAIT_BANDS,
    },
    {
      key: "extraversion",
      name: "外倾性",
      itemIndices: [1, 6, 11, 16, 21, 26, 31, 36, 41, 46],
      aggregation: "mean",
      bands: IPIP_TRAIT_BANDS,
    },
    {
      key: "agreeableness",
      name: "宜人性",
      itemIndices: [2, 7, 12, 17, 22, 27, 32, 37, 42, 47],
      aggregation: "mean",
      bands: IPIP_TRAIT_BANDS,
    },
    {
      key: "neuroticism",
      name: "神经质",
      itemIndices: [4, 9, 14, 19, 24, 29, 34, 39, 44, 49],
      aggregation: "mean",
      bands: IPIP_TRAIT_BANDS,
    },
  ],
};

export const ERQ_SCALE: ScaleDefinition = {
  code: "ERQ",
  name: "情绪调节问卷（ERQ-10）",
  shortName: "ERQ 情绪调节",
  category: "PERSONALITY_RESILIENCE",
  description:
    "评估个体在日常生活中运用“认知重评”与“表达抑制”两种情绪调节策略的习惯倾向，不合算单一总分。",
  timeframePrompt: "请根据你平时应对情绪的真实习惯，选择对以下描述的同意程度（1=非常不同意，7=非常同意）：",
  itemCount: 10,
  hasTotalScore: false,
  totalAggregation: "none",
  cutoffNote:
    "认知重评（题 1,3,5,7,8,10）均分越高代表积极认知调节能力越强；表达抑制（题 2,4,6,9）均分 ≥ 5.0 提示习惯性压抑情绪表达。",
  licenseNotice: "公开学术免许可量表（Gross & John 公开授权用于科研与心理健康教育）。",
  defaultOptions: OPT_1_7_AGREE,
  items: [
    { index: 1, prompt: "当我想体验更多积极情绪（如开心或愉悦）时，我会改变自己看待事情的方式", subscaleKey: "reappraisal" },
    { index: 2, prompt: "我习惯把自己的情绪藏在心里，不流露出来", subscaleKey: "suppression" },
    { index: 3, prompt: "当我想减少消极情绪（如难过或愤怒）时，我会换一个角度去理解事情", subscaleKey: "reappraisal" },
    { index: 4, prompt: "即使感到很开心时，我也会注意不把这种情绪表现出来", subscaleKey: "suppression" },
    { index: 5, prompt: "面对有压力的情境时，我会刻意以让自己保持平静的方式去思考它", subscaleKey: "reappraisal" },
    { index: 6, prompt: "我通过不向外表达来控制自己的情绪", subscaleKey: "suppression" },
    { index: 7, prompt: "当我想感受更多积极情绪时，我会主动调整对当前处境的想法", subscaleKey: "reappraisal" },
    { index: 8, prompt: "我通过改变自己对所处情境的看法来调节情绪", subscaleKey: "reappraisal" },
    { index: 9, prompt: "当我感到消极情绪时，我会尽量确保不让别人看出来", subscaleKey: "suppression" },
    { index: 10, prompt: "当我想少一些消极情绪时，我会调整自己对眼前处境的解读方式", subscaleKey: "reappraisal" },
  ],
  subscales: [
    {
      key: "reappraisal",
      name: "认知重评",
      itemIndices: [1, 3, 5, 7, 8, 10],
      aggregation: "mean",
      bands: [
        { min: 1, max: 2.9999, label: "认知重评运用偏低", riskLevel: "LOW", summary: "较少通过转换视角来缓解情绪压力，可练习认知灵活调节。" },
        { min: 3, max: 4.4999, label: "认知重评中等", riskLevel: "NONE", summary: "具备一定转换视角调节情绪的能力。" },
        { min: 4.5, max: 7, label: "认知重评良好（保护因素）", riskLevel: "NONE", summary: "善于通过积极重构视角调节情绪，属于良好的心理保护因素。" },
      ],
    },
    {
      key: "suppression",
      name: "表达抑制",
      itemIndices: [2, 4, 6, 9],
      aggregation: "mean",
      bands: [
        { min: 1, max: 3.5, label: "低表达抑制（表达自然）", riskLevel: "NONE", summary: "情绪表达相对自然开放，较少长期压抑感受。" },
        { min: 3.5001, max: 4.9999, label: "中等表达抑制", riskLevel: "LOW", summary: "在部分场合倾向于克制情绪流露，可留意是否存在情绪积压。" },
        { min: 5, max: 7, label: "高表达抑制倾向（≥5.0）", riskLevel: "MEDIUM", summary: "较常压抑情绪外露，长期积压可能增加内在消耗，建议寻找安全倾诉渠道。" },
      ],
    },
  ],
};

export const BRS_SCALE: ScaleDefinition = {
  code: "BRS",
  name: "简明心理韧性量表（BRS-6）",
  shortName: "BRS 心理韧性",
  category: "PERSONALITY_RESILIENCE",
  description: "评估个体在遭遇压力、挫折或逆境后恢复平衡与弹性复原的能力（均分 1–5）。",
  timeframePrompt: "请根据你面对困难与挫折时的真实恢复体验，选择对以下每句话的同意程度：",
  itemCount: 6,
  hasTotalScore: true,
  totalAggregation: "mean",
  reverseBase: 6,
  isPositiveScale: true,
  cutoffNote:
    "第 2、4、6 题反向计分（6 - 原始分），计算 6 题均分（1.00–5.00）：< 3.00 为低韧性，3.00–4.30 为正常韧性，> 4.30 为高韧性。",
  licenseNotice: "公开学术免许可量表（Smith 等公开授权非商业科研与心理健康评估使用）。",
  defaultOptions: OPT_1_5_AGREE,
  items: [
    { index: 1, prompt: "经历困难时期后，我通常能很快振作起来" },
    { index: 2, prompt: "面对充满压力的事件时，我很难熬过去", reverse: true },
    { index: 3, prompt: "从充满压力的事情中恢复过来，我不需要花太长时间" },
    { index: 4, prompt: "当不好的事情发生时，我很难重新恢复状态", reverse: true },
    { index: 5, prompt: "我通常能相对顺利地度过艰难时刻" },
    { index: 6, prompt: "遇到生活中的挫折后，我往往需要很长时间才能缓过来", reverse: true },
  ],
  bands: [
    { min: 1, max: 2.2999, label: "心理韧性显著偏低", riskLevel: "HIGH", summary: "逆境后的复原力明显薄弱，建议结合情绪支持增强抗压缓冲资源。" },
    { min: 2.3, max: 2.9999, label: "心理韧性偏低（<3.00）", riskLevel: "MEDIUM", summary: "低于正常韧性参考线（3.00），压力后恢复周期偏长，建议重点关注。" },
    { min: 3, max: 4.3, label: "正常心理韧性", riskLevel: "NONE", summary: "具备稳健的心理弹性，能在经历压力后逐步恢复平衡。" },
    { min: 4.3001, max: 5, label: "高心理韧性", riskLevel: "NONE", summary: "具备较强的逆境复原能力，是优质的心理保护因素。" },
  ],
};
