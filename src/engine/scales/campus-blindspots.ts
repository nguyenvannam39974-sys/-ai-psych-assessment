import type { ScaleDefinition, ScaleOption } from "../types";

const OPT_YES_NO: readonly ScaleOption[] = [
  { value: 0, label: "否" },
  { value: 1, label: "是" },
];

const OPT_1_6_LIKERT: readonly ScaleOption[] = [
  { value: 1, label: "非常不同意" },
  { value: 2, label: "不同意" },
  { value: 3, label: "比较不同意" },
  { value: 4, label: "比较同意" },
  { value: 5, label: "同意" },
  { value: 6, label: "非常同意" },
];

/**
 * ASQ（Ask Suicide-Screening Questions，NIMH 公开免费参考版，5 题是非题）
 * 安全策略（试运行保守安全提示门槛，不等同于临床诊断或真实临床零漏报）：
 * - 第 1–5 题中任意一题选 1=是，无论总分、效度或是否完整答卷，一律独立触发 crisisFlag=true、riskLevel=CRITICAL、CRISIS 即时求助卡展示。
 * - 结合 src/lib/asq-protocol.ts 同步区分急性阳性（Q5=是）、非急性阳性（Q1–Q4 阳性且 Q5=否）、急性待核实（Q5 未知/未答/拒答）与拒答。
 * 题干版本口径登记（B06）：
 * - 第 2 题保留明确死亡条件，对齐 NIMH 官方中文版语义。
 * - 第 3 题当前采用 NIMH 官方英文版时间窗“过去一周（In the past week）”（NIMH 中文译本为“过去几周”），已登记于 docs/HANDOFF.md 待临床负责人最终签认并冻结全文。
 */
export const ASQ_SCALE: ScaleDefinition = {
  code: "ASQ",
  name: "青少年自杀风险筛查工具（ASQ）",
  shortName: "ASQ 安全风险快筛",
  category: "COMPREHENSIVE_CLINICAL",
  description:
    "美国国家心理健康研究院（NIMH）公开的 5 题快速安全风险筛查工具，用于校园及门诊场景快速识别自伤与轻生风险线索。",
  timeframePrompt: "请根据你近期与此刻的真实感受，如实回答以下 5 个问题（选“是”或“否”）：",
  itemCount: 5,
  hasTotalScore: true,
  totalAggregation: "sum",
  cutoffNote:
    "保守安全提示门槛（非临床诊断或真实临床零漏报）：第 1–5 题任一题选“是”即独立展示 120 / 12356 即时求助指引并暂停后续普通量表，同时记录第 5 题急性核实状态（区分急性阳性、非急性阳性与急性未知）。",
  licenseNotice:
    "美国国家心理健康研究院（NIMH）公开免费筛查工具参考版，仅供校园安全快筛与危机预警，不构成医疗诊断。",
  defaultOptions: OPT_YES_NO,
  items: [
    {
      index: 1,
      prompt: "在过去几周里，你是否曾希望自己已经死去？",
      isCrisisItem: true,
    },
    {
      index: 2,
      prompt: "在过去几周里，你是否曾觉得如果你死了，你自己或家人会过得更好？",
      isCrisisItem: true,
    },
    {
      index: 3,
      // 口径登记：采用 NIMH 英文原版“过去一周（In the past week）”，供临床负责人最终签认（见 docs/HANDOFF.md）
      prompt: "在过去一周里，你是否曾有过结束自己生命的想法？",
      isCrisisItem: true,
    },
    {
      index: 4,
      prompt: "你是否曾经尝试过结束自己的生命？",
      isCrisisItem: true,
    },
    {
      index: 5,
      prompt: "【急性追问】你现在正有结束自己生命的想法吗？",
      isCrisisItem: true,
    },
  ],
  bands: [
    {
      min: 0,
      max: 0,
      label: "当前未触发安全筛查阳性项",
      riskLevel: "NONE",
      summary: "五项核心安全快筛均选否，仅反映作答当下状态；如后续出现明显困扰或无助感，仍请随时求助。",
    },
    {
      min: 1,
      max: 5,
      label: "安全风险筛查阳性（触发危机拦截）",
      riskLevel: "CRITICAL",
      summary: "存在安全风险阳性项，须立即启动人工安全核实与急救支持流程。",
    },
  ],
  crisisRules: [
    {
      code: "ASQ_ITEM_1_POSITIVE",
      description: "ASQ 第 1 题（近几周希望死去）选“是”（试运行保守零漏报口径）",
      itemIndex: 1,
      thresholdGte: 1,
    },
    {
      code: "ASQ_ITEM_2_POSITIVE",
      description: "ASQ 第 2 题（觉得如果死了自己或家人会过得更好）选“是”（试运行保守零漏报口径）",
      itemIndex: 2,
      thresholdGte: 1,
    },
    {
      code: "ASQ_ITEM_3_POSITIVE",
      description: "ASQ 第 3 题（近一周有结束生命想法）选“是”（试运行保守零漏报口径）",
      itemIndex: 3,
      thresholdGte: 1,
    },
    {
      code: "ASQ_ITEM_4_POSITIVE",
      description: "ASQ 第 4 题（既往自伤/自杀尝试）选“是”（试运行保守零漏报口径）",
      itemIndex: 4,
      thresholdGte: 1,
    },
    {
      code: "ASQ_ITEM_5_ACUTE_POSITIVE",
      description: "ASQ 第 5 题（此刻正有结束生命想法）急性阳性触发危机拦截",
      itemIndex: 5,
      thresholdGte: 1,
    },
  ],
};

/**
 * SAS-SV（Smartphone Addiction Scale - Short Version，Kwon et al., 2013 学术参考版）
 * 10 题，1–6 分李克特量表，总分 10–60。
 */
export const SASSV_SCALE: ScaleDefinition = {
  code: "SAS-SV",
  name: "智能手机成瘾量表简版（SAS-SV）",
  shortName: "SAS-SV 手机使用筛查",
  category: "SUBSTANCE",
  description:
    "评估智能手机使用对日常计划、注意力、躯体不适、停用焦躁及人际生活的影响程度，用于校园数字习惯自我觉察。",
  timeframePrompt: "请根据你近期的真实手机使用习惯，评估你对以下 10 项描述的同意程度：",
  itemCount: 10,
  hasTotalScore: true,
  totalAggregation: "sum",
  cutoffNote:
    "总分 10–60；无性别必填场景采用保守参考分段（10–25 可控、26–30 轻度偏多、31–40 需关注、41–60 负荷较高）；原版学术截断值为男性 ≥ 31、女性 ≥ 33，仅供非临床参考，不构成医疗诊断。",
  licenseNotice:
    "公开学术研究参考版（Kwon et al., 2013），仅供非商业校园自我觉察与心理健康辅导参考，不构成医疗诊断。",
  defaultOptions: OPT_1_6_LIKERT,
  items: [
    { index: 1, prompt: "因为使用智能手机，我没能按计划完成原本安排好的学习或工作任务" },
    { index: 2, prompt: "因为使用智能手机，我在上课、做作业或工作时很难集中注意力" },
    { index: 3, prompt: "因为长时间使用智能手机，我感到手腕或颈部后面酸痛不适" },
    { index: 4, prompt: "我无法忍受身边没有智能手机的感觉" },
    { index: 5, prompt: "当智能手机不在手边时，我会感到焦躁、心神不宁或坐立不安" },
    { index: 6, prompt: "即使当下没有在使用智能手机，我脑海里也总是惦记着它" },
    { index: 7, prompt: "即使智能手机已经明显影响到我的日常生活，我也绝不愿意减少或停用" },
    { index: 8, prompt: "为了不错过别人发来的消息或社交动态，我会不停地查看智能手机" },
    { index: 9, prompt: "我使用智能手机的时间经常比我原本打算的要长得多" },
    { index: 10, prompt: "身边的人曾提醒或告诉我，我使用智能手机实在太多了" },
  ],
  bands: [
    {
      min: 10,
      max: 25,
      label: "手机使用总体可控",
      riskLevel: "NONE",
      summary: "当前手机使用习惯处于相对可控范围，未见明显生活节奏干扰。",
    },
    {
      min: 26,
      max: 30,
      label: "手机使用轻度偏多",
      riskLevel: "LOW",
      summary: "手机使用时长或查看频率略有偏高，建议留意睡前与学习时段边界。",
    },
    {
      min: 31,
      max: 40,
      label: "手机过度使用关注区间",
      riskLevel: "MEDIUM",
      summary: "已达过度使用参考关注区间（31–40 分），建议主动调整屏幕习惯并与心理老师交流。",
    },
    {
      min: 41,
      max: 60,
      label: "手机过度使用负荷较高",
      riskLevel: "HIGH",
      summary: "手机使用已对作息、专注或情绪产生较明显影响，建议尽快寻求专业心理支持与结构化调整。",
    },
  ],
};

/**
 * SCOFF（进食困扰快筛问卷，Morgan et al., 1999 公开临床快筛）
 * 5 题是非题（0=否 / 1=是），总分 0–5；经典临床初筛临界值 >= 2，>= 3 为高风险。
 * 语言合规红线：严禁体重羞辱、外貌评判或任何节食/减重建议。
 */
export const SCOFF_SCALE: ScaleDefinition = {
  code: "SCOFF",
  name: "进食困扰快筛问卷（SCOFF）",
  shortName: "SCOFF 进食困扰快筛",
  category: "DISTRESS_SOMATIC",
  description:
    "国际通用的 5 题进食困扰快速筛查问卷，用于温和识别饮食失控感、催吐行为或被进食念头过度占据等线索。",
  timeframePrompt: "请根据你近期的真实饮食体验，如实回答以下 5 个问题（选“是”或“否”）：",
  itemCount: 5,
  hasTotalScore: true,
  totalAggregation: "sum",
  cutoffNote:
    "总分 0–5；经典临床快筛临界值为总分 ≥ 2（初筛阳性，建议专业心理或医学评估），3–5 提示显著进食困扰风险。仅作健康快筛，严禁用于外貌或体型评判。",
  licenseNotice:
    "公开临床快筛参考版（Morgan et al., 1999，BMJ），仅供校园健康初筛与转介参考，不构成医疗诊断。",
  defaultOptions: OPT_YES_NO,
  items: [
    { index: 1, prompt: "你是否会因为觉得吃得过饱不舒服，而刻意让自己呕吐？" },
    { index: 2, prompt: "你是否会担心自己对吃多少东西失去了控制？" },
    { index: 3, prompt: "你是否在最近三个月内体重在短时间内出现过明显下降，超过 6 公斤（约 1 英石）？" },
    { index: 4, prompt: "即使身边的人说你已经偏瘦了，你是否仍然觉得自己过重？" },
    { index: 5, prompt: "你是否觉得食物和进食念头几乎主导了你的日常生活？" },
  ],
  bands: [
    {
      min: 0,
      max: 0,
      label: "未见明显进食困扰线索",
      riskLevel: "NONE",
      summary: "当前未呈现明显进食困扰快筛线索，保持规律、温和的三餐节奏即可。",
    },
    {
      min: 1,
      max: 1,
      label: "少量进食顾虑体验",
      riskLevel: "LOW",
      summary: "存在单条进食顾虑线索，未达快筛阳性线，建议留意压力与饮食情绪变化。",
    },
    {
      min: 2,
      max: 2,
      label: "进食困扰初筛阳性（≥2）",
      riskLevel: "MEDIUM",
      summary: "达到 SCOFF 经典初筛阳性参考线（2 分），建议主动与心理老师或专业医生交流评估。",
    },
    {
      min: 3,
      max: 5,
      label: "显著进食困扰风险（≥3）",
      riskLevel: "HIGH",
      summary: "进食相关困扰较为集中且负荷较高，建议尽快联系学校心理中心、监护人或医院心理科/临床营养科开展专业面诊评估。",
    },
  ],
};
