import { describe, expect, it } from "vitest";
import {
  ENGINE_VERSION,
  INCOMPLETE_SEVERITY_LABEL,
  SCALE_LIST,
  evaluateAssessment,
  getScaleDefinition,
} from "@/engine";
import { GET as getScalesApi } from "@/app/api/scales/route";
import { TREND_METRICS_BY_SCALE, getSubscaleRange } from "@/lib/scale-metrics";

function makeAnswers(values: number[]): Record<string, number> {
  const result: Record<string, number> = {};
  values.forEach((v, idx) => {
    result[String(idx + 1)] = v;
  });
  return result;
}

describe("V1.5 引擎版本、API 27 套目录与指标隔离校验", () => {
  it("ENGINE_VERSION 应为 1.5.0，且 GET /api/scales 返回 27 套量表与 9 个场景分类", async () => {
    expect(ENGINE_VERSION).toBe("1.5.0");
    expect(SCALE_LIST).toHaveLength(27);

    const res = await getScalesApi();
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.total).toBe(27);
    expect(json.scales).toHaveLength(27);
    expect(json.categories.length).toBeGreaterThanOrEqual(8);
    expect(json.categories.length).toBeLessThanOrEqual(10);

    const scl90 = json.scales.find((s: { code: string }) => s.code === "SCL-90");
    expect(scl90.licenseNotice).toContain("国内非商业试运行参考版");
    expect(scl90.licenseNotice).toContain("正式商用前需核实版权");
  });

  it("scale-metrics 应覆盖全部 24 套量表，且 SCL-90 与 DASS-21 同名维度区间互不冲突", () => {
    for (const scale of SCALE_LIST) {
      expect(TREND_METRICS_BY_SCALE[scale.code].length).toBeGreaterThanOrEqual(1);
    }
    expect(getSubscaleRange("depression", "DASS-21")).toEqual({
      min: 0,
      max: 42,
      reference: 14,
    });
    expect(getSubscaleRange("depression", "SCL-90")).toEqual({
      min: 1,
      max: 5,
      reference: 2,
    });
  });
});

describe("SCL-90（90 题 / 10 因子 / 阳性项与均分 / 第 15 题危机拦截）", () => {
  it("10 个标准因子应无遗漏无重复覆盖全部 1..90 题", () => {
    const scale = getScaleDefinition("SCL-90");
    expect(scale.itemCount).toBe(90);
    expect(scale.subscales).toHaveLength(10);

    const seen = new Set<number>();
    for (const sub of scale.subscales!) {
      for (const idx of sub.itemIndices) {
        expect(seen.has(idx)).toBe(false);
        seen.add(idx);
      }
    }
    expect(seen.size).toBe(90);
  });

  it("应准确计算总分、总均分、阳性项目数(>=2)、阳性症状均分及因子均分临界(>=2 / >=3)", () => {
    // 默认全 1 分（总分 90，阳性数 0），再把敌对因子[11,24,63,67,74,81]全部设为 3 分（均分 3.0 -> HIGH），
    // 再把躯体化[1,4,12,27,40,42,48,49,52,53,56,58]全部设为 2 分（均分 2.0 -> MEDIUM）
    const vals = new Array<number>(90).fill(1);
    const hostilityIdx = [11, 24, 63, 67, 74, 81];
    const somaIdx = [1, 4, 12, 27, 40, 42, 48, 49, 52, 53, 56, 58];
    for (const i of hostilityIdx) vals[i - 1] = 3;
    for (const i of somaIdx) vals[i - 1] = 2;

    // 预期总分：72*1 + 12*2 + 6*3 = 72 + 24 + 18 = 114
    // 阳性项目数：18；阳性症状总分：24 + 18 = 42；阳性症状均分：42 / 18 = 2.33
    // 总均分：114 / 90 = 1.27
    const res = evaluateAssessment({
      scaleCode: "SCL-90",
      answers: makeAnswers(vals),
      durationSec: 300,
    });

    expect(res.totalScore).toBe(114);
    expect(res.crisisFlag).toBe(false);
    expect(res.riskLevel).toBe("HIGH");
    expect(res.extraMetrics.globalSeverityIndex).toBe(1.27);
    expect(res.extraMetrics.positiveItemCount).toBe(18);
    expect(res.extraMetrics.negativeItemCount).toBe(72);
    expect(res.extraMetrics.positiveSymptomDistressIndex).toBe(2.33);
    expect(res.extraMetrics.factorsAbove2Count).toBe(2);
    expect(res.extraMetrics.factorsAbove3Count).toBe(1);
    expect(res.triggeredRules).toContain("SCL90_FACTOR_GTE_2");
    expect(res.triggeredRules).toContain("SCL90_FACTOR_GTE_3");

    expect(res.subScores.find((s) => s.key === "hostility")?.score).toBe(3);
    expect(res.subScores.find((s) => s.key === "somatization")?.score).toBe(2);
    expect(res.topHighItems).toHaveLength(4);
    expect(res.topHighItems[0]?.rawScore).toBe(3);
    expect(res.topHighItems[0]?.maxOption).toBe(5);
    // P1-3：纯症状量表低分维度不直接等同于现实保护性支持资源
    expect(res.protectiveFactors).toEqual([]);
  });

  it("第 15 题（想结束自己的生命）>= 2 必须触发试运行期保守危机拦截（含不完整答卷与本地离线兜底）", () => {
    const vals = new Array<number>(90).fill(1);
    vals[14] = 2; // 第 15 题 = 2（很轻）即触发试运行保守危机拦截
    const mildCrisis = evaluateAssessment({
      scaleCode: "SCL-90",
      answers: makeAnswers(vals),
      durationSec: 200,
    });
    expect(mildCrisis.crisisFlag).toBe(true);
    expect(mildCrisis.riskLevel).toBe("CRITICAL");
    expect(mildCrisis.triggeredRules).toContain("SCL90_ITEM15_SUICIDE");

    vals[14] = 3; // 第 15 题 = 3 同样触发危机
    const res = evaluateAssessment({
      scaleCode: "SCL-90",
      answers: makeAnswers(vals),
      durationSec: 200,
    });
    expect(res.crisisFlag).toBe(true);
    expect(res.riskLevel).toBe("CRITICAL");
    expect(res.triggeredRules).toContain("SCL90_ITEM15_SUICIDE");

    // 第 15 题 = 1（没有）不应触发危机
    vals[14] = 1;
    const nonCrisis = evaluateAssessment({
      scaleCode: "SCL-90",
      answers: makeAnswers(vals),
      durationSec: 200,
    });
    expect(nonCrisis.crisisFlag).toBe(false);

    // 不完整答卷但第 15 题 = 2 或 4 仍强制触发危机拦截
    const incompleteCrisis = evaluateAssessment({
      scaleCode: "SCL-90",
      answers: { "1": 1, "15": 2 },
      durationSec: 20,
    });
    expect(incompleteCrisis.crisisFlag).toBe(true);
    expect(incompleteCrisis.riskLevel).toBe("CRITICAL");
    expect(incompleteCrisis.validityFlags).toContain("INCOMPLETE");
  });
});

describe("IPIP-50 大五人格（反向计分 + 严禁打临床风险标签）", () => {
  it("即使 5 维度全极端值，riskLevel 也必须恒为 NONE，且准确执行 18 道反向题计分", () => {
    const scale = getScaleDefinition("IPIP-50");
    // 外倾性全部反向得分最高（正向选5，反向选1 -> 均分 5.0 高倾向）
    // 神经质全部正向选5，反向选1 -> 神经质均分 5.0 高倾向，但依然不打任何临床风险标签！
    // 其余三维度全选 3 -> 均分 3.0 中等倾向
    const answers: Record<string, number> = {};
    for (const item of scale.items) {
      if (item.subscaleKey === "extraversion" || item.subscaleKey === "neuroticism") {
        answers[String(item.index)] = item.reverse ? 1 : 5;
      } else {
        answers[String(item.index)] = 3;
      }
    }

    const res = evaluateAssessment({
      scaleCode: "IPIP-50",
      answers,
      durationSec: 180,
    });

    expect(res.totalScore).toBeNull();
    expect(res.riskLevel).toBe("NONE");
    expect(res.crisisFlag).toBe(false);
    expect(res.extraMetrics.isNonClinical).toBe(true);
    expect(res.subScores.every((s) => s.riskLevel === "NONE")).toBe(true);
    expect(res.subScores.find((s) => s.key === "extraversion")?.score).toBe(5);
    expect(res.subScores.find((s) => s.key === "extraversion")?.label).toBe("高倾向");
    expect(res.subScores.find((s) => s.key === "neuroticism")?.score).toBe(5);
    expect(res.subScores.find((s) => s.key === "neuroticism")?.label).toBe("高倾向");
    expect(res.subScores.find((s) => s.key === "openness")?.label).toBe("中等倾向");
    expect(res.protectiveFactors).toContain("外倾性（高倾向）");
  });
});

describe("CBI / ASRS-v1.1 / GPS-9 倦怠、专注与拖延验证", () => {
  it("CBI 应校验 0/25/50/75/100 分制、第 10 题反向计分及 >=50 / >=75 阈值", () => {
    expect(() =>
      evaluateAssessment({
        scaleCode: "CBI",
        answers: { "1": 10 },
        durationSec: 60,
      })
    ).toThrow(/分值非法/);

    // 个人倦怠(1-6)=75 -> 75(HIGH); 学业/工作倦怠(7-13): 正向全50，第10题反向选50(100-50=50) -> 50(MEDIUM); 人际(14-19)=25 -> 25(NONE)
    const vals = [
      75, 75, 75, 75, 75, 75,
      50, 50, 50, 50, 50, 50, 50,
      25, 25, 25, 25, 25, 25,
    ];
    const res = evaluateAssessment({
      scaleCode: "CBI",
      answers: makeAnswers(vals),
      durationSec: 90,
    });

    expect(res.subScores.find((s) => s.key === "personalBurnout")?.score).toBe(75);
    expect(res.subScores.find((s) => s.key === "workBurnout")?.score).toBe(50);
    expect(res.subScores.find((s) => s.key === "interpersonalBurnout")?.score).toBe(25);
    expect(res.riskLevel).toBe("HIGH");
    expect(res.extraMetrics.burnoutDimensionsGte50).toBe(2);
    expect(res.extraMetrics.burnoutDimensionsGte75).toBe(1);
    expect(res.triggeredRules).toContain("CBI_BURNOUT_GTE_50");
    expect(res.triggeredRules).toContain("CBI_HIGH_BURNOUT_GTE_75");
    expect(res.protectiveFactors).toEqual([]);

    // 校验第 10 题反向计分生效：第 10 题选 0（从不有精力陪伴家人）-> 反向 100 分
    const revVals = [...vals];
    revVals[9] = 0; // item 10 = 0 -> scored 100 -> work sum = 6*50 + 100 = 400 -> 400/7 = 57.14
    const revRes = evaluateAssessment({
      scaleCode: "CBI",
      answers: makeAnswers(revVals),
      durationSec: 90,
    });
    expect(revRes.subScores.find((s) => s.key === "workBurnout")?.score).toBe(57.14);
  });

  it("ASRS-v1.1 应严格按 WHO 官方阴影阈值（题1-3>=2，题4-6>=3）判断达标数 >= 4", () => {
    // 题1-3全选2（3项达标），题4选2（未达标！因题4-6需>=3），题5-6选0 -> 共 3 项达标（阴性）
    const neg = evaluateAssessment({
      scaleCode: "ASRS-v1.1",
      answers: makeAnswers([2, 2, 2, 2, 0, 0]),
      durationSec: 30,
    });
    expect(neg.extraMetrics.asrsPositiveCount).toBe(3);
    expect(neg.extraMetrics.asrsScreenPositive).toBe(false);
    expect(neg.riskLevel).toBe("LOW");

    // 题4改为 3 -> 共 4 项达标（阳性）
    const pos = evaluateAssessment({
      scaleCode: "ASRS-v1.1",
      answers: makeAnswers([2, 2, 2, 3, 0, 0]),
      durationSec: 30,
    });
    expect(pos.extraMetrics.asrsPositiveCount).toBe(4);
    expect(pos.extraMetrics.asrsScreenPositive).toBe(true);
    expect(pos.riskLevel).toBe("MEDIUM");
    expect(pos.triggeredRules).toContain("ASRS_SCREEN_POSITIVE_GTE_4");
  });

  it("GPS-9 应正确执行第 3,5,8 题反向计分（6 - raw）", () => {
    // 正向题[1,2,4,6,7,9]=5，反向题[3,5,8]=1 -> 全部得 5 分 => 满分 45 (HIGH)
    const high = evaluateAssessment({
      scaleCode: "GPS-9",
      answers: makeAnswers([5, 5, 1, 5, 1, 5, 5, 1, 5]),
      durationSec: 40,
    });
    expect(high.totalScore).toBe(45);
    expect(high.riskLevel).toBe("HIGH");
    expect(high.triggeredRules).toContain("GPS9_HIGH_GTE_37");

    // 正向全 1，反向全 5 -> 全部得 1 分 => 最低 9 (NONE)
    const low = evaluateAssessment({
      scaleCode: "GPS-9",
      answers: makeAnswers([1, 1, 5, 1, 5, 1, 1, 5, 1]),
      durationSec: 40,
    });
    expect(low.totalScore).toBe(9);
    expect(low.riskLevel).toBe("NONE");
  });
});

describe("SPIN / ULS-8 / ERQ / BRS / ECR-12 社交、情绪调节、韧性与依恋验证", () => {
  it("SPIN 应准确区分 18(NONE) / 19(LOW) / 31(MEDIUM) / 41(HIGH) 四档临界", () => {
    const scoreOf = (target: number) => {
      const vals = new Array<number>(17).fill(0);
      let rem = target;
      for (let i = 0; i < 17 && rem > 0; i++) {
        const add = Math.min(4, rem);
        vals[i] = add;
        rem -= add;
      }
      return evaluateAssessment({
        scaleCode: "SPIN",
        answers: makeAnswers(vals),
        durationSec: 60,
      });
    };

    expect(scoreOf(18).riskLevel).toBe("NONE");
    expect(scoreOf(19).riskLevel).toBe("LOW");
    expect(scoreOf(31).riskLevel).toBe("MEDIUM");
    expect(scoreOf(41).riskLevel).toBe("HIGH");
    expect(scoreOf(41).extraMetrics.severityTier).toBe("SEVERE");
  });

  it("ULS-8 应准确执行第 3,6 题反向计分（5 - raw）", () => {
    // 正向[1,2,4,5,7,8]=4，反向[3,6]=1 -> 全 4 分 => 32 (HIGH)
    const high = evaluateAssessment({
      scaleCode: "ULS-8",
      answers: makeAnswers([4, 4, 1, 4, 4, 1, 4, 4]),
      durationSec: 30,
    });
    expect(high.totalScore).toBe(32);
    expect(high.riskLevel).toBe("HIGH");

    // 正向=1，反向=4 -> 全 1 分 => 8 (NONE)
    const low = evaluateAssessment({
      scaleCode: "ULS-8",
      answers: makeAnswers([1, 1, 4, 1, 1, 4, 1, 1]),
      durationSec: 30,
    });
    expect(low.totalScore).toBe(8);
    expect(low.riskLevel).toBe("NONE");
  });

  it("ERQ 不合算总分，应准确计算认知重评与表达抑制双维度均分及保护因素", () => {
    // 认知重评[1,3,5,7,8,10]=6 -> 均分 6.0 (保护因素); 表达抑制[2,4,6,9]=2 -> 均分 2.0 (保护因素)
    const res = evaluateAssessment({
      scaleCode: "ERQ",
      answers: makeAnswers([6, 2, 6, 2, 6, 2, 6, 6, 2, 6]),
      durationSec: 40,
    });
    expect(res.totalScore).toBeNull();
    expect(res.subScores.find((s) => s.key === "reappraisal")?.score).toBe(6);
    expect(res.subScores.find((s) => s.key === "suppression")?.score).toBe(2);
    expect(res.riskLevel).toBe("NONE");
    expect(res.protectiveFactors).toContain("认知重评");
    expect(res.protectiveFactors).toContain("情绪自然表达（低表达抑制）");
  });

  it("BRS 应准确执行第 2,4,6 题反向计分（6 - raw）并按均分 1–5 分段", () => {
    // 正向[1,3,5]=5，反向[2,4,6]=1 -> 均分 5.0 (高韧性 NONE)
    const high = evaluateAssessment({
      scaleCode: "BRS",
      answers: makeAnswers([5, 1, 5, 1, 5, 1]),
      durationSec: 25,
    });
    expect(high.totalScore).toBe(5);
    expect(high.riskLevel).toBe("NONE");
    expect(high.protectiveFactors).toContain("心理韧性与复原力");

    // 正向[1,3,5]=2，反向[2,4,6]=4 -> 全得 2 分 => 均分 2.0 (显著偏低 HIGH)
    const low = evaluateAssessment({
      scaleCode: "BRS",
      answers: makeAnswers([2, 4, 2, 4, 2, 4]),
      durationSec: 25,
    });
    expect(low.totalScore).toBe(2);
    expect(low.riskLevel).toBe("HIGH");
    expect(low.triggeredRules).toContain("BRS_LOW_RESILIENCE_LT_3");
  });

  it("ECR-12 不合算总分，应准确计算依恋焦虑与含反向题(1,5,9,11)的依恋回避均分", () => {
    // 焦虑[2,4,6,8,10,12]=6 -> 均分 6.0 (HIGH)
    // 回避[1(R),3,5(R),7,9(R),11(R)]: 反向题选 6 (8-6=2)，正向题选 2 -> 均分 2.0 (NONE)
    const res = evaluateAssessment({
      scaleCode: "ECR-12",
      answers: makeAnswers([6, 6, 2, 6, 6, 6, 2, 6, 6, 6, 6, 6]),
      durationSec: 50,
    });
    expect(res.totalScore).toBeNull();
    expect(res.subScores.find((s) => s.key === "attachmentAnxiety")?.score).toBe(6);
    expect(res.subScores.find((s) => s.key === "attachmentAvoidance")?.score).toBe(2);
    expect(res.riskLevel).toBe("HIGH");
    expect(res.triggeredRules).toContain("ECR12_HIGH_ANXIETY");
    expect(res.protectiveFactors).toEqual([]);
  });
});

describe("OCI-R / MDQ 专项临床初筛与 P0-1 证据止损验证", () => {
  it("OCI-R 应汇总 6 因子并准确判定临界 >= 21", () => {
    // 6因子共18题：前 7 题给 3 分 => 总分 21 (MEDIUM)
    const vals = new Array<number>(18).fill(0);
    for (let i = 0; i < 7; i++) vals[i] = 3;
    const pos = evaluateAssessment({
      scaleCode: "OCI-R",
      answers: makeAnswers(vals),
      durationSec: 60,
    });
    expect(pos.totalScore).toBe(21);
    expect(pos.subScores).toHaveLength(6);
    expect(pos.riskLevel).toBe("MEDIUM");
    expect(pos.triggeredRules).toContain("OCIR_CUTOFF_GTE_21");
    expect(pos.extraMetrics.cutoffGte21).toBe(true);

    vals[0] = 2; // 总分 20 (LOW)
    const neg = evaluateAssessment({
      scaleCode: "OCI-R",
      answers: makeAnswers(vals),
      durationSec: 60,
    });
    expect(neg.totalScore).toBe(20);
    expect(neg.riskLevel).toBe("LOW");
    expect(neg.extraMetrics.cutoffGte21).toBe(false);
  });

  it("MDQ 应严格执行经典阳性三条件（核心>=7 + 共发=是 + 功能影响>=中度）", () => {
    // 7 项核心为是 + 共发=1 + 影响=2(中度) => 阳性 HIGH
    const positiveVals = [1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 1, 2];
    const pos = evaluateAssessment({
      scaleCode: "MDQ",
      answers: makeAnswers(positiveVals),
      durationSec: 60,
    });
    expect(pos.totalScore).toBe(7);
    expect(pos.riskLevel).toBe("HIGH");
    expect(pos.triggeredRules).toContain("MDQ_POSITIVE_SCREEN");
    expect(pos.extraMetrics.mdqScreenPositive).toBe(true);
    expect(pos.severityLabel).toContain("精神科面诊评估");

    // 仅功能影响=1（轻微），不满足三条件 -> MEDIUM 非阳性
    const mildImpairment = evaluateAssessment({
      scaleCode: "MDQ",
      answers: makeAnswers([1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 1, 1]),
      durationSec: 60,
    });
    expect(mildImpairment.riskLevel).toBe("MEDIUM");
    expect(mildImpairment.extraMetrics.mdqScreenPositive).toBe(false);
    expect(mildImpairment.triggeredRules).not.toContain("MDQ_POSITIVE_SCREEN");
  });

  it("P0-1 止损：未触发危机的不完整新量表答卷应清空 topHighItems / protectiveFactors / extraMetrics", () => {
    const inc = evaluateAssessment({
      scaleCode: "OCI-R",
      answers: { "1": 4, "2": 4, "3": 4 },
      durationSec: 30,
    });
    expect(inc.validityFlags).toContain("INCOMPLETE");
    expect(inc.totalScore).toBeNull();
    expect(inc.severityLabel).toBe(INCOMPLETE_SEVERITY_LABEL);
    expect(inc.topHighItems).toEqual([]);
    expect(inc.protectiveFactors).toEqual([]);
    expect(inc.extraMetrics).toEqual({});
  });
});
