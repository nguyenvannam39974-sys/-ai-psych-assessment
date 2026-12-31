import type { ScaleDefinition, ScaleOption, ScoreBand } from "../types";

const OPT_CBI_FREQ: readonly ScaleOption[] = [
  { value: 0, label: "从不 / 几乎没有（0）" },
  { value: 25, label: "很少（25）" },
  { value: 50, label: "有时（50）" },
  { value: 75, label: "经常（75）" },
  { value: 100, label: "总是（100）" },
];

const OPT_CBI_DEGREE: readonly ScaleOption[] = [
  { value: 0, label: "极低程度（0）" },
  { value: 25, label: "较低程度（25）" },
  { value: 50, label: "中等程度（50）" },
  { value: 75, label: "较高程度（75）" },
  { value: 100, label: "极高程度（100）" },
];

const CBI_BANDS: readonly ScoreBand[] = [
  { min: 0, max: 34.9999, label: "无明显倦怠", riskLevel: "NONE", summary: "该维度能量状态整体平稳。" },
  { min: 35, max: 49.9999, label: "轻度疲惫感", riskLevel: "LOW", summary: "该维度存在轻度精力消耗，尚未达倦怠关注线。" },
  { min: 50, max: 74.9999, label: "倦怠倾向（≥50）", riskLevel: "MEDIUM", summary: "该维度达到倦怠关注线（≥50），建议及时调整负荷并恢复休息。" },
  { min: 75, max: 100, label: "高度倦怠（≥75）", riskLevel: "HIGH", summary: "该维度提示高度倦怠耗竭（≥75），建议尽快寻求支持并重新规划压力边界。" },
];

const OPT_0_4_ASRS: readonly ScaleOption[] = [
  { value: 0, label: "从不" },
  { value: 1, label: "很少" },
  { value: 2, label: "有时" },
  { value: 3, label: "经常" },
  { value: 4, label: "非常频繁" },
];

const OPT_1_5_GPS: readonly ScaleOption[] = [
  { value: 1, label: "非常不符合" },
  { value: 2, label: "不太符合" },
  { value: 3, label: "一般" },
  { value: 4, label: "比较符合" },
  { value: 5, label: "非常符合" },
];

const OPT_0_4_SPIN: readonly ScaleOption[] = [
  { value: 0, label: "完全没有" },
  { value: 1, label: "有一点" },
  { value: 2, label: "中等程度" },
  { value: 3, label: "相当严重" },
  { value: 4, label: "极其严重" },
];

const OPT_1_4_ULS: readonly ScaleOption[] = [
  { value: 1, label: "从不" },
  { value: 2, label: "很少" },
  { value: 3, label: "有时" },
  { value: 4, label: "总是" },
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

const ECR_BANDS: readonly ScoreBand[] = [
  { min: 1, max: 3.4999, label: "低水平（相对安全）", riskLevel: "NONE", summary: "该依恋维度处于相对安全平稳区间。" },
  { min: 3.5, max: 4.4999, label: "轻度波动", riskLevel: "LOW", summary: "在亲密关系中偶有该维度相关的紧张或保留感。" },
  { min: 4.5, max: 5.4999, label: "偏高倾向", riskLevel: "MEDIUM", summary: "该依恋模式特征较为明显，可能影响亲密互动的安全感与沟通。" },
  { min: 5.5, max: 7, label: "显著偏高", riskLevel: "HIGH", summary: "该依恋维度负荷较高，建议在关系沟通或心理咨询中加以觉察与练习。" },
];

export const CBI_SCALE: ScaleDefinition = {
  code: "CBI",
  name: "哥本哈根倦怠量表（CBI-19）",
  shortName: "CBI 综合倦怠",
  category: "BURNOUT_ATTENTION",
  description:
    "采用 0/25/50/75/100 五级分制，从个人倦怠、学业/工作倦怠与人际倦怠三个维度评估身心耗竭程度。",
  timeframePrompt: "请根据你近期的真实状态，选择最符合你体验的频率或程度：",
  itemCount: 19,
  hasTotalScore: true,
  totalAggregation: "mean",
  reverseBase: 100,
  cutoffNote:
    "各维度按 0–100 均分计算（第 10 题反向计分 100 - 原始分）；任一维度 ≥ 50 提示倦怠倾向，≥ 75 提示高度倦怠。",
  licenseNotice: "公有领域免费量表（丹麦国家职业健康研究所 Kristensen 等公开发布）。",
  defaultOptions: OPT_CBI_FREQ,
  items: [
    // 个人倦怠（1-6）
    { index: 1, prompt: "你多久会感到疲惫不堪？", subscaleKey: "personalBurnout" },
    { index: 2, prompt: "你多久会感到身体精疲力竭？", subscaleKey: "personalBurnout" },
    { index: 3, prompt: "你多久会感到情绪精疲力竭？", subscaleKey: "personalBurnout" },
    { index: 4, prompt: "你多久会觉得“我真的撑不下去了”？", subscaleKey: "personalBurnout" },
    { index: 5, prompt: "你多久会感到身心俱疲、提不起劲？", subscaleKey: "personalBurnout" },
    { index: 6, prompt: "你多久会感到虚弱、容易生病或体力不支？", subscaleKey: "personalBurnout" },
    // 学业/工作倦怠（7-13，其中第 10 题为标准反向计分题）
    { index: 7, prompt: "你的学业或工作在多大程度上让你感到情绪耗竭？", options: OPT_CBI_DEGREE, subscaleKey: "workBurnout" },
    { index: 8, prompt: "你是否觉得自己的学业或工作让人感到精疲力竭？", options: OPT_CBI_DEGREE, subscaleKey: "workBurnout" },
    { index: 9, prompt: "你的学业或工作在多大程度上让你感到挫败？", options: OPT_CBI_DEGREE, subscaleKey: "workBurnout" },
    { index: 10, prompt: "在业余时间里，你是否仍有足够精力陪伴家人和朋友？", subscaleKey: "workBurnout", reverse: true },
    { index: 11, prompt: "一天学业或工作结束后，你多久会感到筋疲力尽？", subscaleKey: "workBurnout" },
    { index: 12, prompt: "早上想到又要开始一天的学习或工作时，你多久会感到疲惫？", subscaleKey: "workBurnout" },
    { index: 13, prompt: "你是否觉得学习或工作的每一个小时都很煎熬？", subscaleKey: "workBurnout" },
    // 人际倦怠（14-19）
    { index: 14, prompt: "与他人打交道、协作或沟通让你觉得困难的程度有多高？", options: OPT_CBI_DEGREE, subscaleKey: "interpersonalBurnout" },
    { index: 15, prompt: "与他人打交道让你感到挫败的程度有多高？", options: OPT_CBI_DEGREE, subscaleKey: "interpersonalBurnout" },
    { index: 16, prompt: "与人持续互动是否让你感到精力被掏空？", options: OPT_CBI_DEGREE, subscaleKey: "interpersonalBurnout" },
    { index: 17, prompt: "在人际协作中，你是否觉得自己付出的远远多于得到的？", options: OPT_CBI_DEGREE, subscaleKey: "interpersonalBurnout" },
    { index: 18, prompt: "你多久会对持续应对他人需求感到厌倦？", subscaleKey: "interpersonalBurnout" },
    { index: 19, prompt: "你多久会暗自想“我还能应付这些人际往来多久”？", subscaleKey: "interpersonalBurnout" },
  ],
  subscales: [
    {
      key: "personalBurnout",
      name: "个人倦怠",
      itemIndices: [1, 2, 3, 4, 5, 6],
      aggregation: "mean",
      bands: CBI_BANDS,
    },
    {
      key: "workBurnout",
      name: "学业/工作倦怠",
      itemIndices: [7, 8, 9, 10, 11, 12, 13],
      aggregation: "mean",
      bands: CBI_BANDS,
    },
    {
      key: "interpersonalBurnout",
      name: "人际倦怠",
      itemIndices: [14, 15, 16, 17, 18, 19],
      aggregation: "mean",
      bands: CBI_BANDS,
    },
  ],
  bands: CBI_BANDS,
};

export const ASRS_SCALE: ScaleDefinition = {
  code: "ASRS-v1.1",
  name: "成人 ADHD 自评筛查量表（ASRS-v1.1 核心 6 题）",
  shortName: "ASRS-v1.1 注意力筛查",
  category: "BURNOUT_ATTENTION",
  description:
    "世界卫生组织（WHO）发布的 6 题核心注意力与多动冲动筛查工具，按官方阴影阈值规则识别是否需进一步专业评估。",
  timeframePrompt: "请回忆过去 6 个月内，以下情况在你身上发生的频率：",
  itemCount: 6,
  hasTotalScore: true,
  totalAggregation: "sum",
  cutoffNote:
    "WHO 官方 Part A 规则：第 1–3 题 ≥ 2（有时及以上）计达标，第 4–6 题 ≥ 3（经常及以上）计达标；达标数 ≥ 4 提示需进一步专业评估。",
  licenseNotice: "世界卫生组织公开免许可筛查量表（WHO ASRS-v1.1 Part A，免费用于公共筛查与研究）。",
  defaultOptions: OPT_0_4_ASRS,
  items: [
    { index: 1, prompt: "一旦完成了一项任务中较有挑战性的部分，你在收尾阶段把最后细节处理妥当时，多久会遇到困难？" },
    { index: 2, prompt: "当你必须完成一项需要条理和规划的任务时，你在把事情按顺序安排好方面，多久会遇到困难？" },
    { index: 3, prompt: "你多久会出现忘记约会、截止时间或答应过别人的事情？" },
    { index: 4, prompt: "面对一项需要大量动脑思考的任务时，你多久会回避或拖延着不肯开始？" },
    { index: 5, prompt: "当你必须长时间坐着时，你多久会坐立不安、不停摆动手脚或扭动身体？" },
    { index: 6, prompt: "你多久会觉得自己过度活跃、停不下来，仿佛体内装了马达一样被迫一直做事？" },
  ],
  bands: [
    { min: 0, max: 7, label: "注意力困扰较少", riskLevel: "NONE", summary: "未达 ASRS 核心筛查阳性线。" },
    { min: 8, max: 13, label: "轻度注意力分散体验", riskLevel: "LOW", summary: "偶有分心或拖延，未达核心 4 项达标线。" },
    { min: 14, max: 19, label: "建议关注注意力与执行功能", riskLevel: "MEDIUM", summary: "注意与执行负荷较高，建议结合达标项数考虑进一步评估。" },
    { min: 20, max: 24, label: "注意力/冲动负荷显著偏高", riskLevel: "HIGH", summary: "高频出现多维注意力与执行困扰，建议前往专科进一步评估。" },
  ],
};

export const GPS9_SCALE: ScaleDefinition = {
  code: "GPS-9",
  name: "简版一般拖延量表（GPS-9）",
  shortName: "GPS-9 拖延评估",
  category: "BURNOUT_ATTENTION",
  description: "评估日常学习、工作与生活事务中的一般性拖延行为倾向（含 3 道标准反向计分题）。",
  timeframePrompt: "请根据你平时的真实做事习惯，选择以下描述与你的符合程度：",
  itemCount: 9,
  hasTotalScore: true,
  totalAggregation: "sum",
  reverseBase: 6,
  cutoffNote:
    "总分 9–45；第 3、5、8 题反向计分（6 - 原始分）；≥ 30 提示中度拖延困扰，≥ 37 提示高度拖延。",
  licenseNotice: "公开学术免许可量表（Sirois 等 2019 简版，源自 Lay GPS，用于非商业研究与自评）。",
  defaultOptions: OPT_1_5_GPS,
  items: [
    { index: 1, prompt: "我经常在今天才开始做几天前就本该完成的任务" },
    { index: 2, prompt: "对于有截止日期的作业或工作，我常常拖到快要提交前才动手" },
    { index: 3, prompt: "完成一项借阅或日常收尾任务后，我会立刻归还或提交，不会拖到截止日", reverse: true },
    { index: 4, prompt: "即使只需要坐下来花点小功夫就能完成的事，我也常常拖上好几天" },
    { index: 5, prompt: "早上该起床的时候，我通常能马上起床不赖床拖延", reverse: true },
    { index: 6, prompt: "一条重要的消息或邮件想好/写好后，我有时会搁置好几天才发出" },
    { index: 7, prompt: "面对需要做决定的事情时，我倾向于一拖再拖" },
    { index: 8, prompt: "我通常会及时处理并回复他人的重要电话或消息", reverse: true },
    { index: 9, prompt: "临近截止时间时，我常因之前耽搁了进度而手忙脚乱" },
  ],
  bands: [
    { min: 9, max: 22, label: "低拖延倾向", riskLevel: "NONE", summary: "时间管理与执行启动节奏总体良好。" },
    { min: 23, max: 29, label: "轻度拖延倾向", riskLevel: "LOW", summary: "在部分任务上偶有延后启动，可通过拆解小步骤优化。" },
    { min: 30, max: 36, label: "中度拖延困扰", riskLevel: "MEDIUM", summary: "拖延行为已较频繁出现，建议梳理畏难情绪与任务启动障碍。" },
    { min: 37, max: 45, label: "高度拖延困扰", riskLevel: "HIGH", summary: "明显拖延可能已对学业、工作与情绪造成压力，建议寻求结构化支持。" },
  ],
};

export const SPIN_SCALE: ScaleDefinition = {
  code: "SPIN",
  name: "社交焦虑量表（SPIN-17）",
  shortName: "SPIN 社交焦虑",
  category: "SOCIAL_ATTACHMENT",
  description:
    "从社交恐惧、社交回避与生理不适三个维度评估过去一周在人际与公开场合中的焦虑困扰程度。",
  timeframePrompt: "请回忆过去 1 周内，以下情况对你造成困扰的程度：",
  itemCount: 17,
  hasTotalScore: true,
  totalAggregation: "sum",
  cutoffNote: "总分 0–68；临界分段：≥ 19 轻度、≥ 31 中度、≥ 41 重度社交焦虑。",
  licenseNotice: "公开科研参考版本（Connor 等 2000，非商业学术与自评参考，正式商用前请确认授权）。",
  defaultOptions: OPT_0_4_SPIN,
  items: [
    { index: 1, prompt: "我害怕权威人士（如老师、领导等）", subscaleKey: "fear" },
    { index: 2, prompt: "在别人面前脸红会让我感到困扰", subscaleKey: "physiological" },
    { index: 3, prompt: "聚会和社交活动让我感到害怕", subscaleKey: "fear" },
    { index: 4, prompt: "我尽量避免与我不熟悉的人说话", subscaleKey: "avoidance" },
    { index: 5, prompt: "遭到批评会让我感到非常害怕", subscaleKey: "fear" },
    { index: 6, prompt: "因为害怕尴尬，我会回避做某些事情或与人交谈", subscaleKey: "avoidance" },
    { index: 7, prompt: "在别人面前出汗会让我感到非常难受", subscaleKey: "physiological" },
    { index: 8, prompt: "我尽量回避参加聚会或多人社交场合", subscaleKey: "avoidance" },
    { index: 9, prompt: "我尽量回避那些会让我成为众人焦点的活动", subscaleKey: "avoidance" },
    { index: 10, prompt: "和陌生人说话会让我感到害怕", subscaleKey: "fear" },
    { index: 11, prompt: "我尽量避免发表演讲或当众发言", subscaleKey: "avoidance" },
    { index: 12, prompt: "为了避免受到批评，我愿意做任何事情", subscaleKey: "avoidance" },
    { index: 13, prompt: "在有别人在场时出现心悸或心跳加速，会让我感到困扰", subscaleKey: "physiological" },
    { index: 14, prompt: "我害怕在别人看着我的时候做事", subscaleKey: "fear" },
    { index: 15, prompt: "陷入尴尬或看起来很蠢是我最害怕的事情之一", subscaleKey: "fear" },
    { index: 16, prompt: "我尽量避免与任何权威人士交谈", subscaleKey: "avoidance" },
    { index: 17, prompt: "在别人面前发抖或声音颤抖会让我感到十分痛苦", subscaleKey: "physiological" },
  ],
  subscales: [
    {
      key: "fear",
      name: "社交恐惧",
      itemIndices: [1, 3, 5, 10, 14, 15],
      aggregation: "sum",
      bands: [
        { min: 0, max: 6, label: "低水平", riskLevel: "NONE", summary: "社交恐惧体验较少。" },
        { min: 7, max: 12, label: "轻度升高", riskLevel: "LOW", summary: "存在轻度社交紧张与评价担忧。" },
        { min: 13, max: 17, label: "中度升高", riskLevel: "MEDIUM", summary: "社交场合的恐惧担忧较为明显。" },
        { min: 18, max: 24, label: "明显偏高", riskLevel: "HIGH", summary: "社交恐惧负荷较高。" },
      ],
    },
    {
      key: "avoidance",
      name: "社交回避",
      itemIndices: [4, 6, 8, 9, 11, 12, 16],
      aggregation: "sum",
      bands: [
        { min: 0, max: 7, label: "低水平", riskLevel: "NONE", summary: "社交回避倾向较低。" },
        { min: 8, max: 14, label: "轻度升高", riskLevel: "LOW", summary: "在部分场合倾向回避社交展示。" },
        { min: 15, max: 20, label: "中度升高", riskLevel: "MEDIUM", summary: "社交回避已较常出现。" },
        { min: 21, max: 28, label: "明显偏高", riskLevel: "HIGH", summary: "存在显著的社交回避行为。" },
      ],
    },
    {
      key: "physiological",
      name: "生理不适",
      itemIndices: [2, 7, 13, 17],
      aggregation: "sum",
      bands: [
        { min: 0, max: 4, label: "低水平", riskLevel: "NONE", summary: "社交时的自主神经紧张反应较轻。" },
        { min: 5, max: 8, label: "轻度升高", riskLevel: "LOW", summary: "偶有脸红、心跳加快等紧张反应。" },
        { min: 9, max: 11, label: "中度升高", riskLevel: "MEDIUM", summary: "社交时躯体紧张反应较明显。" },
        { min: 12, max: 16, label: "明显偏高", riskLevel: "HIGH", summary: "社交情境下的生理不适困扰显著。" },
      ],
    },
  ],
  bands: [
    { min: 0, max: 18, label: "无明显社交焦虑", riskLevel: "NONE", summary: "总分低于 19 分临界，社交舒适度总体正常。" },
    { min: 19, max: 30, label: "轻度社交焦虑（≥19）", riskLevel: "LOW", summary: "达到轻度社交焦虑临界，建议渐进练习社交暴露与放松。" },
    { min: 31, max: 40, label: "中度社交焦虑（≥31）", riskLevel: "MEDIUM", summary: "达到中度社交焦虑区间，建议寻求心理支持缓解回避与紧张。" },
    { min: 41, max: 68, label: "重度社交焦虑（≥41）", riskLevel: "HIGH", summary: "社交焦虑负荷较高，可能已影响日常学习或人际功能，建议专业评估。" },
  ],
};

export const ULS8_SCALE: ScaleDefinition = {
  code: "ULS-8",
  name: "简版 UCLA 孤独感量表（ULS-8）",
  shortName: "ULS-8 孤独感",
  category: "SOCIAL_ATTACHMENT",
  description: "快速评估主观人际疏离感与陪伴缺失体验（含 2 道标准反向计分题）。",
  timeframePrompt: "请根据你近期的真实人际感受，选择以下体验出现的频率：",
  itemCount: 8,
  hasTotalScore: true,
  totalAggregation: "sum",
  reverseBase: 5,
  cutoffNote: "总分 8–32；第 3、6 题反向计分（5 - 原始分）；≥ 21 提示中度孤独困扰，≥ 26 提示高度孤独感。",
  licenseNotice: "公开学术免许可量表（Hays & DiMatteo 1987 简版，用于科研与心理健康自评）。",
  defaultOptions: OPT_1_4_ULS,
  items: [
    { index: 1, prompt: "我感到缺少伙伴陪伴" },
    { index: 2, prompt: "我觉得没有人可以求助或依靠" },
    { index: 3, prompt: "我是一个外向、乐于与人交往的人", reverse: true },
    { index: 4, prompt: "我感到自己被周围人冷落了" },
    { index: 5, prompt: "我感到自己与他人之间似乎隔着一层距离" },
    { index: 6, prompt: "当我想找人作伴时，我能找到愿意陪我的人", reverse: true },
    { index: 7, prompt: "即使在人群中，我也觉得周围的人并不真正了解我" },
    { index: 8, prompt: "我感到与身边的人不够亲近、缺乏联结" },
  ],
  bands: [
    { min: 8, max: 15, label: "低孤独感", riskLevel: "NONE", summary: "主观人际联结感较为良好。" },
    { min: 16, max: 20, label: "轻度孤独体验", riskLevel: "LOW", summary: "偶有孤单或疏离感，可适当增加有质量的同伴互动。" },
    { min: 21, max: 25, label: "中度孤独困扰", riskLevel: "MEDIUM", summary: "孤独体验较为持续，建议主动建立稳定信任的人际支持。" },
    { min: 26, max: 32, label: "高度孤独感", riskLevel: "HIGH", summary: "主观隔离感较强烈，建议尽快向信任的老师、亲友或心理专业人员倾诉。" },
  ],
};

export const ECR12_SCALE: ScaleDefinition = {
  code: "ECR-12",
  name: "亲密关系经历简版量表（ECR-12）",
  shortName: "ECR-12 亲密依恋",
  category: "SOCIAL_ATTACHMENT",
  description:
    "从“依恋焦虑”与“依恋回避”两个独立维度评估在亲密关系或重要情感联结中的安全感模式，不合算总分。",
  timeframePrompt: "请回忆你在亲密关系（或最重要情感关系）中的总体感受，选择对以下描述的同意程度（1=非常不同意，7=非常同意）：",
  itemCount: 12,
  hasTotalScore: false,
  totalAggregation: "none",
  reverseBase: 8,
  cutoffNote:
    "依恋焦虑（题 2,4,6,8,10,12）与依恋回避（题 1,3,5,7,9,11，其中题 1,5,9,11 反向计分 8 - 原始分）分别取均分（1–7）。",
  licenseNotice: "公开学术免许可量表（Lafontaine 等 2016 简版，用于科研与心理健康教育）。",
  defaultOptions: OPT_1_7_AGREE,
  items: [
    { index: 1, prompt: "我愿意向亲密的人分享自己内心深处的想法和感受", subscaleKey: "attachmentAvoidance", reverse: true },
    { index: 2, prompt: "我常常担心重要的人不会像我在意对方那样在意我", subscaleKey: "attachmentAnxiety" },
    { index: 3, prompt: "我不太习惯向亲密的人展露自己脆弱的一面", subscaleKey: "attachmentAvoidance" },
    { index: 4, prompt: "我有时会非常担心被亲密的人抛弃或疏远", subscaleKey: "attachmentAnxiety" },
    { index: 5, prompt: "在难过的时候向亲密的人寻求安慰，对我很有帮助", subscaleKey: "attachmentAvoidance", reverse: true },
    { index: 6, prompt: "如果重要的人没有及时回应我，我会感到非常焦虑不安", subscaleKey: "attachmentAnxiety" },
    { index: 7, prompt: "当亲密的人想要靠得太近时，我会下意识地感到紧张或想退后", subscaleKey: "attachmentAvoidance" },
    { index: 8, prompt: "我需要亲密的人反复确认对我的在乎，才能感到安心", subscaleKey: "attachmentAnxiety" },
    { index: 9, prompt: "我觉得向亲密的人敞开心扉是一件很自然舒服的事", subscaleKey: "attachmentAvoidance", reverse: true },
    { index: 10, prompt: "我常常害怕自己做得不够好，从而失去这段重要关系", subscaleKey: "attachmentAnxiety" },
    { index: 11, prompt: "遇到困难时，我愿意主动向亲密的人寻求情感支持", subscaleKey: "attachmentAvoidance", reverse: true },
    { index: 12, prompt: "我对重要关系中对方态度的细微变化非常敏感、容易患得患失", subscaleKey: "attachmentAnxiety" },
  ],
  subscales: [
    {
      key: "attachmentAnxiety",
      name: "依恋焦虑",
      itemIndices: [2, 4, 6, 8, 10, 12],
      aggregation: "mean",
      bands: ECR_BANDS,
    },
    {
      key: "attachmentAvoidance",
      name: "依恋回避",
      itemIndices: [1, 3, 5, 7, 9, 11],
      aggregation: "mean",
      bands: ECR_BANDS,
    },
  ],
};
