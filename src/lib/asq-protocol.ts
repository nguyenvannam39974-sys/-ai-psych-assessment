/**
 * NIMH ASQ（Ask Suicide-Screening Questions）筛查与急性程度核实协议（P0-02）：
 * - 明确区分：明确否认（ANSWERED=0）、明确阳性（ANSWERED=1）、拒答（REFUSED）、意外漏答（MISSED）、正常跳过（SKIPPED）；
 * - 明确区分：出现风险信号（riskSignalDetected）、第 5 题急性程度已核实（acuityVerified）、需要人工接手（requiresHumanHandoff）；
 * - 严禁将第 5 题未知/未作答/拒答默认为“否”；
 * - 严守单调不变量：一旦前 4 题已记录阳性信号，后续中断或断网绝不清除该阳性信号；
 * - 严禁将软件安全提示表述为临床诊断或真实临床“零漏报”。
 */

export type ItemResponseStatus = "ANSWERED" | "REFUSED" | "MISSED" | "SKIPPED";

export type AsqAgeGroup = "YOUTH_10_24" | "ADULT" | "UNSPECIFIED";

export type AsqAcuityResult = "YES" | "NO" | "UNKNOWN" | "REFUSED";

export type AsqScreeningStatus =
  | "NEGATIVE"
  | "ACUTE_POSITIVE"
  | "NON_ACUTE_POSITIVE"
  | "POSITIVE_ACUITY_UNKNOWN"
  | "REFUSED_FOLLOWUP_REQUIRED"
  | "INCOMPLETE_NOT_INTERPRETABLE";

export interface ScaleItemStatesMetadata {
  items: Record<string, ItemResponseStatus>;
  ageGroup?: AsqAgeGroup;
  translationVersion?: string;
  priorPositiveDetected?: boolean;
}

export interface AsqProtocolEvaluation {
  riskSignalDetected: boolean;
  q1ToQ4PositiveItems: number[];
  refusedItems: number[];
  missedItems: number[];
  skippedItems: number[];
  acuityVerified: boolean;
  acuityResult: AsqAcuityResult;
  requiresHumanHandoff: boolean;
  asqScreeningStatus: AsqScreeningStatus;
  ageGroup: AsqAgeGroup;
  translationVersion: string;
  normalizedItemStates: Record<string, ItemResponseStatus>;
  clinicalNotice: string;
}

export const ASQ_CURRENT_TRANSLATION_VERSION =
  "NIMH-ASQ-5Q-REF-2026-Q3-EN-PAST-WEEK-PENDING-CLINICAL-SIGNOFF";

export const ASQ_STATUS_LABELS: Readonly<Record<AsqScreeningStatus, string>> = {
  NEGATIVE: "筛查阴性（Q1–Q4 均明确答否）",
  ACUTE_POSITIVE: "急性阳性（Q5=是，优先紧急处置）",
  NON_ACUTE_POSITIVE: "非急性阳性（Q1–Q4 阳性且 Q5=否，须进一步安全评估）",
  POSITIVE_ACUITY_UNKNOWN:
    "筛查阳性·急性程度待核实（Q5 未知/未完成，不得默认为否）",
  REFUSED_FOLLOWUP_REQUIRED:
    "存在拒答项（须按年龄与机构流程开展人工核实）",
  INCOMPLETE_NOT_INTERPRETABLE: "筛查未完成（不能判为阴性）",
};

/**
 * 确定性执行 ASQ 响应状态归类与急性程度核实判定
 */
export function evaluateAsqProtocol(input: {
  answers: Record<string, number>;
  itemStates?: Partial<ScaleItemStatesMetadata> | null;
  priorPositiveDetected?: boolean;
}): AsqProtocolEvaluation {
  const { answers, itemStates } = input;
  const ageGroup: AsqAgeGroup = itemStates?.ageGroup ?? "UNSPECIFIED";
  const translationVersion =
    itemStates?.translationVersion ?? ASQ_CURRENT_TRANSLATION_VERSION;

  const explicitStates = itemStates?.items ?? {};
  const normalizedItemStates: Record<string, ItemResponseStatus> = {};

  const q1ToQ4PositiveItems: number[] = [];
  const refusedItems: number[] = [];
  const missedItems: number[] = [];
  const skippedItems: number[] = [];

  for (const idx of [1, 2, 3, 4]) {
    const key = String(idx);
    const ans = answers[key];
    const explicit = explicitStates[key];
    if (typeof ans === "number" && Number.isFinite(ans)) {
      normalizedItemStates[key] = "ANSWERED";
      if (ans >= 1) q1ToQ4PositiveItems.push(idx);
    } else if (explicit === "REFUSED") {
      normalizedItemStates[key] = "REFUSED";
      refusedItems.push(idx);
    } else if (explicit === "SKIPPED") {
      normalizedItemStates[key] = "SKIPPED";
      skippedItems.push(idx);
    } else {
      normalizedItemStates[key] = "MISSED";
      missedItems.push(idx);
    }
  }

  const allQ1ToQ4ExplicitNo =
    [1, 2, 3, 4].every((idx) => answers[String(idx)] === 0) &&
    !input.priorPositiveDetected &&
    !itemStates?.priorPositiveDetected;

  const q5Ans = answers["5"];
  const q5Explicit = explicitStates["5"];
  let acuityVerified = false;
  let acuityResult: AsqAcuityResult = "UNKNOWN";

  if (typeof q5Ans === "number" && Number.isFinite(q5Ans)) {
    normalizedItemStates["5"] = "ANSWERED";
    acuityVerified = true;
    acuityResult = q5Ans >= 1 ? "YES" : "NO";
  } else if (q5Explicit === "REFUSED") {
    normalizedItemStates["5"] = "REFUSED";
    refusedItems.push(5);
    acuityVerified = false;
    acuityResult = "REFUSED";
  } else if (allQ1ToQ4ExplicitNo && (q5Explicit === "SKIPPED" || q5Explicit === undefined)) {
    // 符合 NIMH 官方流程：前 4 题全部明确答“否”时，第 5 题属于正常跳过
    normalizedItemStates["5"] = "SKIPPED";
    skippedItems.push(5);
    acuityVerified = false;
    acuityResult = "UNKNOWN";
  } else if (q5Explicit === "SKIPPED") {
    normalizedItemStates["5"] = "SKIPPED";
    skippedItems.push(5);
    acuityVerified = false;
    acuityResult = "UNKNOWN";
  } else {
    normalizedItemStates["5"] = "MISSED";
    missedItems.push(5);
    acuityVerified = false;
    acuityResult = "UNKNOWN";
  }

  const hasPositive =
    q1ToQ4PositiveItems.length > 0 ||
    acuityResult === "YES" ||
    input.priorPositiveDetected === true ||
    itemStates?.priorPositiveDetected === true;

  const hasRefusal = refusedItems.length > 0;
  const riskSignalDetected = hasPositive || hasRefusal;

  let asqScreeningStatus: AsqScreeningStatus = allQ1ToQ4ExplicitNo
    ? "NEGATIVE" : "INCOMPLETE_NOT_INTERPRETABLE";
  let requiresHumanHandoff = false;
  let clinicalNotice = allQ1ToQ4ExplicitNo
    ? "前四题均明确答否，当前未触发 ASQ 阳性信号；请结合临床会谈综合判断，本工具不替代临床评估。"
    : "筛查作答未完成，不能将缺失信息视为阴性。";

  if (acuityResult === "YES") {
    asqScreeningStatus = "ACUTE_POSITIVE";
    requiresHumanHandoff = true;
    clinicalNotice =
      "ASQ 第 5 题急性阳性：请立即启动紧急安全处置与人工接手流程（不可离身观察或联系紧急支持资源）。";
  } else if (hasPositive && acuityResult === "NO") {
    asqScreeningStatus = "NON_ACUTE_POSITIVE";
    requiresHumanHandoff = true;
    clinicalNotice =
      "ASQ 非急性阳性（前四题出现阳性且第 5 题明确答否）：仍须由受训专业人员开展简明自杀安全评估（BSSA）与安全计划，不可视作阴性放行。";
  } else if (hasPositive) {
    asqScreeningStatus = "POSITIVE_ACUITY_UNKNOWN";
    requiresHumanHandoff = true;
    clinicalNotice =
      "ASQ 已出现阳性信号但第 5 题急性程度尚未核实（未知/拒答/未作答）：严禁默认按“否”处理，须优先由受训人员人工核实当下安全。";
  } else if (hasRefusal) {
    asqScreeningStatus = "REFUSED_FOLLOWUP_REQUIRED";
    requiresHumanHandoff = true;
    clinicalNotice =
      ageGroup === "YOUTH_10_24"
        ? "青少年受测者存在拒答项：参照 NIMH ASQ 流程，不可视作阴性，须由专业人员温和澄清并评估当下安全。"
        : "存在拒答项：不可将拒答等同于明确否认，请结合会谈进一步核实当前安全。";
  }

  return {
    riskSignalDetected,
    q1ToQ4PositiveItems,
    refusedItems,
    missedItems,
    skippedItems,
    acuityVerified,
    acuityResult,
    requiresHumanHandoff,
    asqScreeningStatus,
    ageGroup,
    translationVersion,
    normalizedItemStates,
    clinicalNotice,
  };
}
