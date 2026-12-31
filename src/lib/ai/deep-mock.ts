import type { EngineEvaluation, RiskLevel, ScaleCode } from "@/engine";
import { getScaleDefinition } from "@/engine";
import {
  INTERVIEW_STAGES,
  countDeepReportChars,
  countDeepTeacherReportChars,
  type DeepEngineFacts,
  type DeepPersonalFacts,
  type DeepPersonalReport,
  type DeepTeacherFacts,
  type DeepTeacherReport,
} from "./deep-report-schema";

/**
 * 24 套量表通用的确定性深度报告 Mock 组装器（Task 5C-R1 去重与场景化升级版）。
 * 自撰段落（总体画像、维度解读、高分题解释、观察指引）全部为纯中文叙述：
 * 不含阿拉伯数字、百分比、量化分值词、“中文数字+计量单位”、临床断言词与拟人化依赖用语，
 * 可 100% 通过 verifyDeepReportNumbers()；总可读字数由组合搜索收敛到约 850 字。
 */

const lengthOf = (s: string) => Array.from(s.replace(/\s/gu, "")).length;

type Tier = "TRAIT" | "POSITIVE" | RiskLevel;

const OVERVIEW_OPEN: Readonly<
  Record<"TRAIT" | "POSITIVE" | "NONE" | "LOW" | "MEDIUM" | "HIGH", string>
> = {
  TRAIT:
    "这份结果呈现的是受测者相对稳定的性格与应对偏好，并无优劣之分，可作为理解其日常思考方式与人际互动模式的会谈线索。",
  POSITIVE:
    "从本次作答来看，受测者在该量表关注的正向体验或支持资源方面整体较为稳固，可作为后续咨询工作中持续依托的保护性基础。",
  NONE: "从本次作答来看，受测者近期在该量表关注的维度上整体较为平稳，尚未显现出需要集中处理的明显困扰体验。",
  LOW: "从本次作答来看，受测者近期在该量表关注的维度上出现轻微起伏，整体仍处在可通过常规会谈与日常调节稳住的范围内。",
  MEDIUM:
    "从本次作答来看，受测者近期在该量表关注的维度上已呈现出较为集中的困扰体验，值得在会谈中结合具体生活背景深入梳理。",
  HIGH: "从本次作答来看，受测者近期在该量表关注的维度上体验较为集中且强烈，建议在会谈中优先评估现实功能影响与外部支持条件。",
};

const VALIDITY_CAUTION =
  "由于本次作答用时较短或选项较为集中，该份结果的解释力度需保持审慎，建议咨询师结合现场会谈与原卷逐题核实。";

const OVERVIEW_FOLLOWUPS: readonly string[] = [
  "需要说明的是，该结果仅反映受测者填写问卷当下的主观体验，同一个人在不同阶段与生活情境下的作答可能产生波动。",
  "情绪、睡眠、精力与人际体验往往彼此牵动而不会孤立存在，会谈中宜结合生活事件与时间脉络综合看待。",
  "量表结果重在勾勒当前体验模式而非贴标签，单次作答既不能直接推断成因，也不能单独预测后续走向。",
  "若受测者在部分题项上存在犹豫或理解偏差，可在会谈中回溯具体发生情境，以便更准确地把握作答背后的真实含义。",
  "这份结构化呈现可作为会谈展开的切入线索，帮助咨询师与受测者对齐当前关注重点并商定阶段性工作目标。",
  "下文将依次呈现核心维度特征、选分较突出的具体题项、可依托的保护性资源，以及可供会谈参考的阶段行动方向。",
];

const OBSERVATION_GUIDE: readonly string[] = [
  "后续跟进中，可引导受测者留意相关体验在哪些时段与具体场合下更易凸显或趋于缓和，并用简短记录留存情境线索。",
  "可同步关注睡眠节律、饮食状态与日间精力波动，观察躯体节律与情绪变化之间的先后关联，暂不急于单一归因。",
  "在会谈中留意受测者与亲友、伴侣或同事互动体验的变化，区分主动独处需求与人际退缩带来的孤立感。",
  "结合学习或工作中的专注度与任务推进节奏，核实困扰是否已影响到日常社会功能及关键事务的完成。",
  "若受测者在特定时段感觉状态明显好转，可重点回顾当时的具体做法与人际环境，提炼可复制的稳态因素。",
  "安排复测时宜尽量保持相近的时间段与施测情境，提醒受测者如实回溯指定时间窗内的真实感受。",
  "将前后多次复测结果置于生活事件与咨询阶段进程旁对照阅读，往往比单次结果更能清晰反映变化趋势。",
  "若跟进期间受测者困扰出现明显加重或功能受损，请及时启动会谈复核与必要的多学科专业协同支持。",
];

const SCALE_DOMAIN_FOCUS: Readonly<Record<ScaleCode, string>> = {
  "PHQ-9": "近期情绪低落、兴趣与精力节奏",
  "GAD-7": "近期紧张担忧与放松难度",
  "DASS-21": "近一周情绪低落、紧张警觉与压力负荷",
  K10: "近阶段整体心理疲惫与紧绷感",
  "PHQ-15": "近期身体各类不适信号与压力联动",
  AIS: "入睡、夜间安稳与白天精力恢复",
  "PCL-5": "压力事件后的回想、回避与警觉体验",
  RSES: "对自身价值与能力的整体看法",
  MSPSS: "从家人、朋友与重要他人处感受到的支持",
  "WHO-5": "近期积极情绪、平静感与生活活力",
  SWLS: "对当前生活状况的整体满意感受",
  AUDIT: "日常饮酒频率、场合习惯与节制边界",
  "SCL-90": "近一周多维度身心困扰的集中分布",
  "IPIP-50": "日常思考、计划、社交与情绪反应的习惯风格",
  CBI: "个人精力、学业工作投入与人际互动的消耗",
  "ASRS-v1.1": "日常任务收尾、条理规划与专注启动体验",
  "GPS-9": "面对截止任务与日常琐事时的启动拖延习惯",
  SPIN: "在陌生人、评价或当众表达场合中的紧张回避",
  "ULS-8": "主观人际疏离感与被理解的联结体验",
  ERQ: "面对情绪波动时转换视角或克制流露的习惯",
  BRS: "经历压力与挫折后重新稳住节奏的恢复弹性",
  "ECR-12": "在亲密关系中寻求靠近或保持距离的安全感模式",
  "OCI-R": "反复确认、清洁、排序或难以放下的盘旋念头",
  MDQ: "既往精力骤升、睡眠减少与情绪节律的波动体验",
  ASQ: "近期与当下的情绪安全底线与求助支持需求",
  "SAS-SV": "日常智能手机使用节奏、专注边界与屏幕依赖感",
  SCOFF: "日常进食节律、对食物的心理负担与身体温和接纳",
};

interface SceneRule {
  pattern: RegExp;
  scene: string;
  checkPrompt: string;
}

/** 按题干语义提取具体生活场景与可核实问题（严禁使用数字、临床断言词或依赖词） */
const ITEM_SCENE_RULES: readonly SceneRule[] = [
  {
    pattern: /入睡|睡不|醒得太早|睡眠|噩梦|赖床|起床/u,
    scene: "夜间睡眠节律与清晨起身的恢复环节",
    checkPrompt: "可以核实这几天睡前是否刷屏过久、入睡环境是否安静，以及白天的困倦感有没有随之变化。",
  },
  {
    pattern: /手机|屏幕|社交动态|消息/u,
    scene: "日常智能手机使用边界与注意力切换环节",
    checkPrompt: "可以留意频繁拿起手机最常发生在赶任务前、无聊空档还是睡前，以及放下手机后的情绪变化。",
  },
  {
    pattern: /呕吐|吃多少|体重|偏瘦|过重|食物|进食/u,
    scene: "围绕进食节奏与身体感受带来的心理压力",
    checkPrompt: "可以温和留意这些念头是否在压力增大或情绪低落时更容易被放大，并以照顾身体安稳和规律三餐为优先。",
  },
  {
    pattern: /食欲|胃口|吃得太多|恶心|胃部/u,
    scene: "日常三餐胃口与肠胃舒适度",
    checkPrompt: "可以留意饮食波动是否与赶进度、情绪紧绷或作息紊乱出现在同一时期。",
  },
  {
    pattern: /头痛|胸痛|腰痛|肌肉|发麻|心跳|心悸|呼吸|发冷|发热|出汗|发抖|头晕|脸红|身体|软弱无力|疲倦|精疲力竭|筋疲力尽|虚弱/u,
    scene: "身体发出的疲惫或紧绷信号",
    checkPrompt: "可以回想这种身体感受通常在忙碌高峰、情绪紧张还是休息不足时更突出，必要时也留意常规体检。",
  },
  {
    pattern: /专注|注意力|忘性|忘记|决定|脑子变空|条理|顺序|收尾|任务|截止|作业|拖延|拖到|搁置|推迟/u,
    scene: "学习工作中的启动、规划与收尾过程",
    checkPrompt: "可以具体回想是任务太庞大不知从哪起步、环境干扰太多，还是担心做不好才让人迟迟难以下手。",
  },
  {
    pattern: /聚会|社交|陌生人|权威|演讲|发言|批评|尴尬|众人焦点|看着你|谈论你|公开场合|人多/u,
    scene: "需要当众表现或面对他人评价的社交场景",
    checkPrompt: "可以核实紧张感主要出现在发言前、互动中还是结束后反复回想的时刻，以及熟人场合是否会轻松许多。",
  },
  {
    pattern: /孤独|孤单|冷落|距离|亲近|不了解|作伴|同伴|伙伴|依靠|倾诉|敞开心扉|抛弃|疏远|在乎|伴侣|亲密|家人|朋友/u,
    scene: "人际联结与情感靠近的日常体验",
    checkPrompt: "可以区分这种感受是近期环境变动导致联系减少，还是面对亲近的人时一时不知如何开口表达需求。",
  },
  {
    pattern: /检查|洗手|清洗|污垢|摆放|整齐|顺序|数数|数字|攒了|收集|扔东西|闯入|盘旋|赶走|反复/u,
    scene: "日常反复确认或脑海盘旋念头占用的心力",
    checkPrompt: "可以留意这种冲动是否在压力增大、怕出差错时更容易冒出来，以及它平时大约占用了多少日常精力。",
  },
  {
    pattern: /烦躁|脾气|争论|争执|大叫|摔|攻击|打人|破坏|愤怒|易怒/u,
    scene: "情绪紧绷到临界点时的烦躁与冲动反应",
    checkPrompt: "可以回想发火或烦躁之前是不是已经连续压抑了很久，或者刚经历了被打断、不被理解的小摩擦。",
  },
  {
    pattern: /害怕|恐惧|惊恐|担忧|紧张|坐立不安|心神不定|警觉|警惕|惊吓|戒备|回避|避开|出门/u,
    scene: "面对不确定情境时的警觉、担忧或回避冲动",
    checkPrompt: "可以留意担忧最容易在独处安静时放大，还是在具体事件逼近前出现，以及回避之后心情是放松还是更紧。",
  },
  {
    pattern: /哭泣|苦闷|低落|沮丧|绝望|无望|没有希望|没有价值|失败|责怪自己|一无是处|自卑|比不上|骄傲|满意|开心|愉快|兴趣|活力/u,
    scene: "情绪底色、自我评价与生活愉悦感",
    checkPrompt: "可以回想这种感受是整天持续存在，还是在某些具体挫败或疲惫时段里才会一下子涌上来。",
  },
  {
    pattern: /酒精|喝酒|饮酒|标准杯|劝酒/u,
    scene: "社交应酬或情绪减压时的饮酒情境",
    checkPrompt: "可以核实通常是在聚会氛围带动下还是心情烦闷时更容易多喝，以及次日作息和精力有没有受到影响。",
  },
  {
    pattern: /情绪|角度|看法|藏在心里|不流露|不让别人看|熬过去|振作|缓过来|恢复/u,
    scene: "面对情绪波动或逆境挫折时的自我调节方式",
    checkPrompt: "可以回想最近遇到不顺时，这种习惯帮你稳住了场面，还是让真实感受憋在心里更久才散去。",
  },
  {
    pattern: /精力|亢奋|话多|语速|想法飞速|花钱|消费|冲动|活跃/u,
    scene: "精力明显飙升与节奏突然加快的阶段体验",
    checkPrompt: "可以核实这些表现是否持续多日并在同一时期集中出现，以及当时对学习、人际或财务安排带来了什么影响。",
  },
];

type RawEndorsementLevel = "HIGH" | "MID" | "LOW";

/**
 * B02 / B04：依据该题选项量程中位值判定受测者对题干本身的真实认同方向（高 / 中 / 低）。
 * - 严格按原始分 rawScore（item.score）与选项中位值 (min + max) / 2 比较，
 *   绝不将 reverse: true 一律视作“较少赞同”，也不将低分正向题误判为积极线索。
 */
function classifyItemResponseDirection(
  scaleCode: ScaleCode,
  item: { itemId: string; score: number }
): RawEndorsementLevel {
  const scale = getScaleDefinition(scaleCode);
  const matchedItem = scale.items.find((it) => String(it.index) === item.itemId);
  const opts = matchedItem?.options ?? scale.defaultOptions;
  const values = opts.map((o) => o.value);
  const minVal = Math.min(...values);
  const maxVal = Math.max(...values);
  const midVal = (minVal + maxVal) / 2;
  if (Math.abs(item.score - midVal) < 1e-6) return "MID";
  return item.score > midVal ? "HIGH" : "LOW";
}

function buildItemExplanation(
  scaleCode: ScaleCode,
  item: DeepPersonalFacts["topHighItems"][number],
  idx: number
): string {
  const scale = getScaleDefinition(scaleCode);
  const domain = SCALE_DOMAIN_FOCUS[scaleCode];
  const matched = ITEM_SCENE_RULES.find((r) => r.pattern.test(item.itemText));
  const rawLevel = classifyItemResponseDirection(scaleCode, item);

  if (scale.isNonClinical) {
    let dirNote: string;
    if (item.reverse) {
      dirNote =
        rawLevel === "HIGH"
          ? "受测者对该反向表述题高度赞同，经反向折算后指向该维度另一侧更鲜明的风格。"
          : rawLevel === "MID"
            ? "受测者对该反向表述题选择了居中态度，经反向折算后在该维度上呈平衡过渡倾向。"
            : "受测者对该反向表述题偏向较少赞同，经反向折算后更支持该维度正向一侧的风格偏好。";
    } else {
      dirNote =
        rawLevel === "HIGH"
          ? "受测者在该题上认同较为鲜明，体现出日常互动或做事时较稳定的偏好。"
          : rawLevel === "MID"
            ? "受测者在该题上选择了居中态度，体现出随场合调整节奏的弹性风格。"
            : "受测者对该题认同偏少，体现出更偏向该维度另一侧的日常习惯风格。";
    }
    const sceneNote = matched
      ? `贴近${matched.scene}，会谈中可留意其在协作与独处中各自顺手的地方。`
      : `围绕${domain}，会谈中可观察这种习惯在哪些场合更占优势。`;
    return `${dirNote}${sceneNote}`;
  }

  if (item.reverse) {
    if (rawLevel === "LOW") {
      return matched
        ? `受测者对该反向表述题偏向较少赞同，经反向折算后提示在${matched.scene}上感受到较多落差。${matched.checkPrompt}`
        : `受测者对该反向表述题偏向较少赞同，经反向折算后反映在${domain}上当前顺畅度偏弱，建议结合近况核实。`;
    }
    if (rawLevel === "MID") {
      return matched
        ? `受测者对该反向表述题选择了居中态度，经反向折算后在${matched.scene}上处于过渡水平。${matched.checkPrompt}`
        : `受测者对该反向表述题选择了居中态度，经反向折算后反映在${domain}上处于中间过渡水平，可留意不同情境下的起伏。`;
    }
    return matched
      ? `受测者对该反向表述题表示较为赞同，经反向折算后提示在${matched.scene}上承受了较多压力或消耗。${matched.checkPrompt}`
      : `受测者对该反向表述题表示较为赞同，经反向折算后反映在${domain}上当前负荷偏重，建议结合近期经历温和核实。`;
  }

  if (scale.isPositiveScale && !item.reverse) {
    if (rawLevel === "HIGH") {
      return matched
        ? `该正向题认同较为突出，说明在${matched.scene}上保留着积极体验，可留意是什么习惯在支撑。`
        : `该正向题呈现出积极反馈，反映在${domain}上存在值得巩固的稳定来源。`;
    }
    if (rawLevel === "MID") {
      return matched
        ? `该正向题的反馈处于居中水平，说明在${matched.scene}上的积极感受尚不稳定，可留意哪些互动更能带来安心感。`
        : `该正向题的反馈处于居中水平，说明在${domain}上的支持感受尚不稳固，建议结合近况核实日常可用资源。`;
    }
    return matched
      ? `受测者对该正向题认同偏低，提示在${matched.scene}上当前感受到的支持相对不足，建议核实当下最需要的帮助。`
      : `受测者对该正向题认同偏低，提示在${domain}上当前感知支持不足，建议结合近况核实实际需求与可联系的支持渠道。`;
  }

  if (matched) {
    return `这道题指向${matched.scene}，在${domain}中负担较突出。${matched.checkPrompt}`;
  }

  const fallbackLead = [
    `这道题在${domain}中负担较明显，可作为回溯近期真实处境的具体切口。`,
    `该项体验在本次作答里较突出，建议回想近期触发事件与持续时段。`,
    `这一表述对应的体验近期可能更常浮现，可结合生活背景核实其实际影响。`,
  ];
  return fallbackLead[idx % fallbackLead.length]!;
}

function cleanFactorProseName(factorName: string): string {
  const cleaned = factorName
    .replace(/[（(][^）)]*[）)]/gu, "")
    .replace(/^[A-Za-z]+\s*簇[：:]\s*/u, "")
    .replace(/精神病性/gu, "疏离与非常规体验")
    .trim();
  return cleaned || "该核心维度";
}

function buildFactorPattern(
  factorName: string,
  tier: Tier,
  idx: number
): string {
  const cleanName = cleanFactorProseName(factorName);
  const prefix = `「${cleanName}」`;
  if (tier === "TRAIT") {
    return idx % 2 === 0
      ? `${prefix}呈现较稳定的风格偏好，无优劣之分，可作为理解受测者自然节奏的线索。`
      : `${prefix}反映受测者习惯采用的互动与应对风格，可作为会谈理解舒适区的切入点。`;
  }
  if (tier === "POSITIVE") {
    return idx % 2 === 0
      ? `${prefix}呈现出较稳固的正向体验，说明这一方面积累了可保持的日常支撑。`
      : `${prefix}状态总体积极平稳，相关习惯或互动近期发挥了不错的缓冲作用。`;
  }
  if (tier === "NONE") {
    return `${prefix}处于相对平稳范围，近期未见集中不适，可作观察对照基线。`;
  }
  if (tier === "LOW") {
    return `${prefix}出现轻微起伏，更像阶段负荷给出的温和提醒，适合趁早留意。`;
  }
  if (tier === "MEDIUM") {
    return `${prefix}反映的困扰较集中，相关体验近期在思绪或精力中占了不小比重。`;
  }
  return `${prefix}近期体验尤为突出且耗心力，建议优先争取直接稳妥的外部支持。`;
}

function buildFactorImpact(
  factorName: string,
  tier: Tier,
  scaleCode: ScaleCode
): string {
  const cleanName = cleanFactorProseName(factorName);
  const domain = SCALE_DOMAIN_FOCUS[scaleCode];
  if (tier === "TRAIT") {
    return `围绕${domain}，可观察「${cleanName}」在协作、独处时的顺手之处与弹性空间。`;
  }
  if (tier === "POSITIVE") {
    return `可回想近期哪些习惯或互动滋养了「${cleanName}」，压力变大时有意识地保留。`;
  }
  return `日常里，「${cleanName}」相关感受可能在专注、睡前思绪或沟通中显现，可留意高发时段。`;
}

function tierOf(evaluation: EngineEvaluation, riskLevel: RiskLevel): Tier {
  const scale = getScaleDefinition(evaluation.scaleCode);
  if (scale.isNonClinical) return "TRAIT";
  const positiveLike =
    scale.isPositiveScale === true || evaluation.scaleCode === "ERQ";
  if (positiveLike && riskLevel === "NONE") return "POSITIVE";
  return riskLevel === "CRITICAL" ? "HIGH" : riskLevel;
}

function buildPersonalMock(
  facts: DeepPersonalFacts,
  evaluation: EngineEvaluation
): DeepPersonalReport {
  const subRisk = new Map(
    evaluation.subScores.map((s) => [s.name, s.riskLevel] as const)
  );
  const overallTier = tierOf(evaluation, evaluation.riskLevel);
  const openKey = (
    overallTier === "CRITICAL" ? "HIGH" : overallTier
  ) as keyof typeof OVERVIEW_OPEN;
  const open =
    evaluation.scaleCode === "ASQ" && overallTier === "NONE"
      ? "本次作答各项均未呈现明显急迫线索，结果仅反映受测者填写问卷当下的主观状态，建议咨询师结合后续会谈动态持续关注。"
      : OVERVIEW_OPEN[openKey];
  const cautious =
    facts.validityFlags.includes("TOO_FAST") ||
    facts.validityFlags.includes("STRAIGHT_LINING");
  const followups = cautious
    ? [VALIDITY_CAUTION, ...OVERVIEW_FOLLOWUPS]
    : [...OVERVIEW_FOLLOWUPS];

  const focused = facts.factors.filter((f) => f.focus);
  const breakdowns = focused.map((f, i) => {
    const tier = tierOf(evaluation, subRisk.get(f.name) ?? evaluation.riskLevel);
    return {
      factorName: f.name,
      scoreLabel: `${f.score} 分 · ${f.position}`,
      whatItMeasures: f.whatItMeasures!,
      currentPattern: buildFactorPattern(f.name, tier, i),
      dailyImpact: buildFactorImpact(f.name, tier, evaluation.scaleCode),
    };
  });

  const maxHigh = Math.min(3, facts.topHighItems.length);
  const minHigh = Math.min(2, facts.topHighItems.length);
  const maxStrength = Math.min(3, facts.strengthOptions.length);
  const plan = {
    today10Min: facts.actionOptions.today10Min[0]!,
    twoWeekHabits: facts.actionOptions.twoWeekHabits[0]!,
    whenToSeekHelp: facts.actionOptions.whenToSeekHelp[0]!,
  };

  const build = (
    nHigh: number,
    nStrength: number,
    nOpen: number,
    nObs: number
  ): DeepPersonalReport => ({
    kind: "PERSONAL",
    score: {
      scale: facts.scale,
      rawScore: facts.totalScore,
      position: facts.position,
    },
    overview: [open, ...followups.slice(0, nOpen)].join(""),
    factorBreakdowns: breakdowns,
    highItemHighlights: facts.topHighItems.slice(0, nHigh).map((h, i) => ({
      ...h,
      explanation: buildItemExplanation(evaluation.scaleCode, h, i),
    })),
    protectiveStrengths: facts.strengthOptions.slice(0, nStrength),
    actionPlan: plan,
    limitationsAndRetest: {
      ...facts.limitationsAndRetest,
      observationGuide: OBSERVATION_GUIDE.slice(0, nObs).join(""),
    },
  });

  let best: { draft: DeepPersonalReport; cost: number } | null = null;
  for (let nHigh = minHigh; nHigh <= maxHigh; nHigh++) {
    for (let nStrength = 1; nStrength <= maxStrength; nStrength++) {
      for (let nOpen = 0; nOpen <= followups.length; nOpen++) {
        for (let nObs = 1; nObs <= OBSERVATION_GUIDE.length; nObs++) {
          const draft = build(nHigh, nStrength, nOpen, nObs);
          const ov = lengthOf(draft.overview);
          const ob = lengthOf(draft.limitationsAndRetest.observationGuide);
          if (ov < 125 || ov > 225 || ob < 35 || ob > 340) continue;
          const n = countDeepReportChars(draft);
          if (n < 600 || n > 1200) continue;
          const cost = Math.abs(n - 850) * 10 - nHigh * 3 - nStrength;
          if (!best || cost < best.cost) best = { draft, cost };
        }
      }
    }
  }
  if (!best) throw new Error(`DEEP_MOCK_LENGTH_UNSATISFIABLE:${facts.scale}`);
  return best.draft;
}

const TEACHER_OVERVIEW_OPEN: Readonly<
  Record<"TRAIT" | "POSITIVE" | "NONE" | "LOW" | "MEDIUM" | "HIGH", string>
> = {
  TRAIT:
    "本次作答呈现的是学生相对稳定的性格偏好分布，不涉及临床判断，初访重点在于结合学业与人际情境理解其自然适应节奏。",
  POSITIVE:
    "从本次自评整体表现看，学生在所关注的正向体验或支持感受方面保持相对稳固，初访可顺势确认支撑这些状态的日常支点。",
  NONE: "从本次自评整体反馈看，学生近期在所关注领域未呈现集中不适线索，整体作答偏向平稳，初访宜以轻松开放核实为主。",
  LOW: "从本次自评反馈看，学生近期在所关注方面出现轻微波动线索，整体仍在日常调节范围内，初访可了解近期节奏变化与隐性压力。",
  MEDIUM:
    "从本次自评反馈看，学生近期在所关注方面已呈现值得认真关注的集中体验，初访宜温和核实持续时长、触发事件与日常功能影响。",
  HIGH: "从本次自评反馈看，学生近期在所关注方面呈现较为集中且沉重的心理负荷，建议优先安排面对面初访，尽快核实安全与功能状态并联动支持。",
};

const TEACHER_VALIDITY_CAUTION =
  "本次作答伴随耗时偏短或选项集中提示，参考权重需审慎，但不抵消关注线索。";

const TEACHER_OVERVIEW_FOLLOWUPS: readonly string[] = [
  "面谈中建议先倾听学生近期校园与家庭感受，再逐项核实，避免直接贴标签或匆忙下结论。",
  "情绪体验、睡眠、课堂专注与同伴互动常彼此牵动，初访宜把学业节奏与人际背景综合观察。",
  "本次记录仅反映填写当下的自我报告状态，后续应结合出勤、作业投入与随访动态研判。",
  "沟通中注意保护隐私并尊重表达节奏，围绕具体生活情境核实比复述条文更易建立信任。",
];

function buildTeacherCampusObservation(
  factorName: string,
  tier: Tier,
  scaleCode: ScaleCode,
  compact: boolean
): string {
  const cleanName = cleanFactorProseName(factorName);
  const domain = SCALE_DOMAIN_FOCUS[scaleCode];
  if (tier === "TRAIT") {
    return compact
      ? `留意「${cleanName}」偏好在协作与任务中的自然表现。`
      : `结合${domain}，可在小组协作、课堂讨论与日常计划执行中观察「${cleanName}」偏好带来的顺手之处与弹性空间。`;
  }
  if (tier === "POSITIVE") {
    return compact
      ? `关注「${cleanName}」对应的同伴互动或习惯是否稳固。`
      : `围绕${domain}，可在校园日常里留意「${cleanName}」所依托的同伴关系、师长交流或作息习惯是否保持稳固。`;
  }
  return compact
    ? `留意「${cleanName}」表现是否出现在课堂专注与作息中。`
    : `围绕${domain}，可温和留意学生在课堂专注度、作业推进、宿舍作息与同伴沟通中是否流露出与「${cleanName}」相呼应的变化。`;
}

function buildTeacherHypothesis(
  factorName: string,
  tier: Tier,
  compact: boolean
): string {
  const cleanName = cleanFactorProseName(factorName);
  if (tier === "TRAIT") {
    return compact
      ? `待核实该风格在环境切换时是否存在适应张力。`
      : `作为待核实假设，可了解「${cleanName}」偏好在近期学业节奏或人际期待变化时，是发挥了助力还是带来了额外磨合成本。`;
  }
  if (tier === "POSITIVE") {
    return compact
      ? `待核实「${cleanName}」资源在压力期能否顺畅缓冲。`
      : `作为待核实假设，可确认「${cleanName}」所示的积极支撑在近期压力增大的时段里是否依然可及，有无潜在薄弱环节。`;
  }
  if (tier === "NONE") {
    return compact
      ? `待核实日常状态与本次平稳作答是否一致。`
      : `作为待核实假设，可在轻松对话中确认学生真实体验与本次平稳反馈是否一致，留意是否存在未通过问卷表达的顾虑。`;
  }
  return compact
    ? `待核实「${cleanName}」是短期事件触发还是持续影响。`
    : `作为待核实假设，初访宜区分「${cleanName}」所反映的困扰是源于短期考试人际事件，还是已持续较久并牵动日常功能。`;
}

function buildTeacherItemInterviewFocus(
  scaleCode: ScaleCode,
  item: DeepTeacherFacts["topHighItems"][number],
  idx: number,
  compact: boolean
): string {
  const scale = getScaleDefinition(scaleCode);
  const domain = SCALE_DOMAIN_FOCUS[scaleCode];
  const matched = ITEM_SCENE_RULES.find((r) => r.pattern.test(item.itemText));
  const rawLevel = classifyItemResponseDirection(scaleCode, item);
  const topic = matched ? matched.scene : domain;

  if (scale.isNonClinical) {
    if (item.reverse) {
      if (rawLevel === "HIGH") {
        return `学生对该反向表述题高度赞同，经反向折算指向该维度另一侧偏好，初访结合${topic}了解习惯作用。`;
      }
      if (rawLevel === "MID") {
        return `学生对该反向表述题作答居中，经反向折算呈中间倾向，初访围绕${topic}核实不同场合的适应弹性。`;
      }
      return `学生对该反向表述题较少赞同，经反向折算支持该维度正向一侧偏好，初访围绕${topic}了解协作表现。`;
    }
    if (rawLevel === "HIGH") {
      return `学生对该题认同较为鲜明，初访结合${topic}了解该风格在学习合作中的作用。`;
    }
    if (rawLevel === "MID") {
      return `学生对该题作答居中，初访围绕${topic}了解其在不同任务情境下的弹性切换。`;
    }
    return `学生对该题认同偏少，初访围绕${topic}了解其更习惯的节奏与沟通边界。`;
  }

  if (item.reverse) {
    if (rawLevel === "LOW") {
      if (matched) {
        return compact
          ? `学生对该反向题较少赞同，反向折算提示${matched.scene}存在落差，宜温和核实近期情境。`
          : `学生对该反向表述题偏向较少赞同，经反向折算提示${matched.scene}存在明显落差，初访宜温和核实具体事件与变化节点。`;
      }
      return `学生对该反向题较少赞同，反向折算反映在${domain}顺畅度偏弱，初访结合近况核实卡点。`;
    }
    if (rawLevel === "MID") {
      return `学生对该反向表述题作答居中，经反向折算呈过渡水平，初访可结合${topic}核实近期起伏情境。`;
    }
    return `学生对该反向表述题较为赞同，经反向折算提示在${topic}上存在较强压力消耗，初访宜温和了解具体处境。`;
  }

  if (scale.isPositiveScale) {
    if (rawLevel === "HIGH") {
      return matched
        ? `学生对该正向题认同突出，初访可确认${matched.scene}中的积极支点与日常习惯。`
        : `正向题呈现稳定积极线索，初访顺势了解背后日常支撑习惯。`;
    }
    if (rawLevel === "MID") {
      return `学生对该正向题作答居中，在${topic}上的支持感尚不稳定，初访宜核实实际可及资源。`;
    }
    return `学生对该正向题认同偏低，提示在${topic}上当前感知支持偏弱，初访宜温和核实实际需求。`;
  }

  if (matched) {
    return compact
      ? `初访围绕${matched.scene}核实触发时机与对作息影响。`
      : `该题聚焦${matched.scene}，初访宜温和询问其高发时段、近期诱因以及对课堂专注或休息恢复的实际影响。`;
  }

  const fallbacks = [
    `初访围绕${domain}核实该题对应的触发事件与近期变化。`,
    `请学生用日常例子说明该体验出现的场合与常用应对做法。`,
    `初访温和了解该感受近期是否影响作息与人际沟通节律。`,
  ];
  return fallbacks[idx % fallbacks.length]!;
}

function buildTeacherMock(
  facts: DeepTeacherFacts,
  evaluation: EngineEvaluation
): DeepTeacherReport {
  const subRisk = new Map(
    evaluation.subScores.map((s) => [s.name, s.riskLevel] as const)
  );
  const overallTier = tierOf(evaluation, evaluation.riskLevel);
  const openKey = (
    overallTier === "CRITICAL" ? "HIGH" : overallTier
  ) as keyof typeof TEACHER_OVERVIEW_OPEN;
  const domainLead = `结合${SCALE_DOMAIN_FOCUS[evaluation.scaleCode]}来看，`;
  const open =
    evaluation.scaleCode === "ASQ" && overallTier === "NONE"
      ? `${domainLead}本次安全快筛各项均未勾选，当前未呈现急迫安全线索；但该结果仅反映作答当下状态，初访仍宜保持温和开放关注并确认学生日常可及的求助渠道。`
      : `${domainLead}${TEACHER_OVERVIEW_OPEN[openKey]}`;
  const cautious =
    facts.validityFlags.includes("TOO_FAST") ||
    facts.validityFlags.includes("STRAIGHT_LINING");
  const followups = cautious
    ? [TEACHER_VALIDITY_CAUTION, ...TEACHER_OVERVIEW_FOLLOWUPS]
    : [...TEACHER_OVERVIEW_FOLLOWUPS];

  const focusedFactors = facts.factors.filter((f) => f.focus);
  const questions = INTERVIEW_STAGES.map(
    (stage) => facts.questionOptions.find((q) => q.focus === stage)!
  ) as unknown as DeepTeacherReport["questions"];

  const minPat = Math.min(1, facts.patternOptions.length);
  const maxPat = Math.min(2, facts.patternOptions.length);
  const maxRes = Math.min(3, facts.protectiveResourceOptions.length);
  const maxImm = Math.min(2, facts.teacherFollowUpOptions.immediateActions.length);
  const maxSup = Math.min(2, facts.teacherFollowUpOptions.campusSupport.length);
  const maxRef = Math.min(2, facts.teacherFollowUpOptions.referralTriggers.length);

  const build = (
    compact: boolean,
    nOpen: number,
    nPat: number,
    nRes: number,
    nImm: number,
    nSup: number,
    nRef: number
  ): DeepTeacherReport => ({
    kind: "TEACHER",
    score: {
      scale: facts.scale,
      rawScore: facts.totalScore,
      position: facts.position,
    },
    validityFlags: facts.validityFlags,
    validityInterpretation: facts.validityInterpretation,
    riskLevel: facts.riskLevel,
    riskFocus: facts.riskFocus,
    referralCriteria: facts.referralCriteria,
    caseOverview: [open, ...followups.slice(0, nOpen)].join(""),
    factorScores: facts.factors.map(({ name, score, position }) => ({
      name,
      score,
      position,
    })),
    factorInterpretations: focusedFactors.map((f) => {
      const tier = tierOf(evaluation, subRisk.get(f.name) ?? evaluation.riskLevel);
      return {
        factorKey: f.key!,
        factorName: f.name,
        whatItMeasures: f.whatItMeasures!,
        campusObservation: buildTeacherCampusObservation(
          f.name,
          tier,
          evaluation.scaleCode,
          compact
        ),
        hypothesisToVerify: buildTeacherHypothesis(f.name, tier, compact),
      };
    }),
    factorPatterns: facts.patternOptions.slice(0, nPat),
    highItemOriginals: facts.topHighItems.map((h, idx) => ({
      ...h,
      interviewFocus: buildTeacherItemInterviewFocus(
        evaluation.scaleCode,
        h,
        idx,
        compact
      ),
    })),
    protectiveResources: facts.protectiveResourceOptions.slice(0, nRes),
    questions,
    followUpPlan: {
      immediateActions: facts.teacherFollowUpOptions.immediateActions.slice(0, nImm),
      campusSupport: facts.teacherFollowUpOptions.campusSupport.slice(0, nSup),
      referralTriggers: facts.teacherFollowUpOptions.referralTriggers.slice(0, nRef),
    },
    limitationsAndRetest: facts.teacherLimitationsAndRetest,
  });

  let best: { draft: DeepTeacherReport; cost: number } | null = null;
  for (const compact of [false, true]) {
    for (let nOpen = 0; nOpen <= followups.length; nOpen++) {
      for (let nPat = minPat; nPat <= maxPat; nPat++) {
        for (let nRes = 1; nRes <= maxRes; nRes++) {
          for (let nImm = 1; nImm <= maxImm; nImm++) {
            for (let nSup = 1; nSup <= maxSup; nSup++) {
              for (let nRef = 1; nRef <= maxRef; nRef++) {
                const draft = build(compact, nOpen, nPat, nRes, nImm, nSup, nRef);
                const ov = lengthOf(draft.caseOverview);
                if (ov < 125 || ov > 230) continue;
                const n = countDeepTeacherReportChars(draft);
                if (n < 700 || n > 1300) continue;
                const inBandPenalty = n >= 850 && n <= 1100 ? 0 : 1000;
                const cost =
                  inBandPenalty +
                  Math.abs(n - 960) * 10 +
                  (compact ? 15 : 0) -
                  nRes * 2 -
                  nPat * 2;
                if (!best || cost < best.cost) best = { draft, cost };
              }
            }
          }
        }
      }
    }
  }
  if (!best) throw new Error(`DEEP_TEACHER_MOCK_LENGTH_UNSATISFIABLE:${facts.scale}`);
  return best.draft;
}

/** 依据事实包与引擎评估生成确定性深度报告 JSON（个人版 / 教师版）。 */
export function buildDeterministicDeepMockJson(
  facts: DeepEngineFacts,
  evaluation: EngineEvaluation
): string {
  const report =
    facts.kind === "PERSONAL"
      ? buildPersonalMock(facts, evaluation)
      : buildTeacherMock(facts, evaluation);
  return JSON.stringify(report);
}
