import { describe, expect, it } from "vitest";
import {
  SCALE_LIST,
  SCALE_REGISTRY,
  evaluateAssessment,
} from "@/engine";
import { mapRiskLevelToBadge } from "@/components/clinical/RiskAndValidityBadges";

/**
 * 辅助工具：按数组顺序生成题号 "1".."N" 的作答映射
 */
function makeAnswers(values: number[]): Record<string, number> {
  const result: Record<string, number> = {};
  values.forEach((v, idx) => {
    result[String(idx + 1)] = v;
  });
  return result;
}

describe("V1.5 27 套量表目录合规性校验", () => {
  it("应恰好包含 27 套指定量表，严禁包含 MHT，且题号连续完整", () => {
    expect(SCALE_LIST).toHaveLength(27);
    expect("MHT" in SCALE_REGISTRY).toBe(false);

    for (const scale of SCALE_LIST) {
      expect(scale.items).toHaveLength(scale.itemCount);
      scale.items.forEach((item, idx) => {
        expect(item.index).toBe(idx + 1);
        expect(item.prompt.trim().length).toBeGreaterThan(0);
      });
    }
  });
});

describe("PHQ-9 确定性计分与第 9 题危机强制拦截", () => {
  it("正常值（总分 4，第 9 题=0）不触发预警", () => {
    const res = evaluateAssessment({
      scaleCode: "PHQ-9",
      answers: makeAnswers([1, 1, 0, 1, 0, 1, 0, 0, 0]),
      durationSec: 45,
    });
    expect(res.totalScore).toBe(4);
    expect(res.riskLevel).toBe("NONE");
    expect(res.crisisFlag).toBe(false);
    expect(res.validityFlags).toEqual([]);
  });

  it("临界值（总分 10，第 9 题=0）判定为中度并记录临界规则", () => {
    const res = evaluateAssessment({
      scaleCode: "PHQ-9",
      answers: makeAnswers([2, 2, 1, 1, 1, 1, 1, 1, 0]),
      durationSec: 45,
    });
    expect(res.totalScore).toBe(10);
    expect(res.riskLevel).toBe("MEDIUM");
    expect(res.crisisFlag).toBe(false);
    expect(res.triggeredRules).toContain("PHQ9_CUTOFF_GTE_10");
  });

  it("即使总分仅 1 分，只要第 9 题 >= 1 强制触发 crisisFlag=true & CRITICAL", () => {
    const res = evaluateAssessment({
      scaleCode: "PHQ-9",
      answers: makeAnswers([0, 0, 0, 0, 0, 0, 0, 0, 1]),
      durationSec: 40,
    });
    expect(res.totalScore).toBe(1);
    expect(res.crisisFlag).toBe(true);
    expect(res.riskLevel).toBe("CRITICAL");
    expect(res.triggeredRules).toContain("PHQ9_ITEM9_SELF_HARM");
  });

  it("未答完但已作答第 9 题 >= 1 时，仍须强制触发危机拦截并标记 INCOMPLETE", () => {
    const res = evaluateAssessment({
      scaleCode: "PHQ-9",
      answers: { "1": 0, "9": 2 },
      durationSec: 30,
    });
    expect(res.crisisFlag).toBe(true);
    expect(res.riskLevel).toBe("CRITICAL");
    expect(res.validityFlags).toContain("INCOMPLETE");
  });
});

describe("GAD-7 确定性计分", () => {
  it("应正确识别正常、临界（>=10）与重度（>=15）区间", () => {
    const normal = evaluateAssessment({
      scaleCode: "GAD-7",
      answers: makeAnswers([1, 1, 0, 1, 0, 1, 0]),
      durationSec: 30,
    });
    expect(normal.totalScore).toBe(4);
    expect(normal.riskLevel).toBe("NONE");

    const cutoff = evaluateAssessment({
      scaleCode: "GAD-7",
      answers: makeAnswers([2, 2, 1, 2, 1, 1, 1]),
      durationSec: 30,
    });
    expect(cutoff.totalScore).toBe(10);
    expect(cutoff.riskLevel).toBe("MEDIUM");
    expect(cutoff.triggeredRules).toContain("GAD7_CUTOFF_GTE_10");

    const severe = evaluateAssessment({
      scaleCode: "GAD-7",
      answers: makeAnswers([3, 2, 2, 2, 2, 2, 2]),
      durationSec: 30,
    });
    expect(severe.totalScore).toBe(15);
    expect(severe.riskLevel).toBe("HIGH");
  });
});

describe("DASS-21 分量表 ×2 换算且不合算总分", () => {
  it("应严格按抑郁/焦虑/压力题号归属求和 ×2，且 totalScore 为 null", () => {
    // 抑郁[3,5,10,13,16,17,21] 每题给 2 -> 原始 14 -> ×2 = 28（极重度 HIGH）
    // 焦虑[2,4,7,9,15,19,20] 每题给 1 -> 原始 7 -> ×2 = 14（中度 MEDIUM）
    // 压力[1,6,8,11,12,14,18] 每题给 0 -> 原始 0 -> ×2 = 0（正常 NONE）
    const depressionIdx = new Set([3, 5, 10, 13, 16, 17, 21]);
    const anxietyIdx = new Set([2, 4, 7, 9, 15, 19, 20]);
    const answers: Record<string, number> = {};
    for (let i = 1; i <= 21; i++) {
      if (depressionIdx.has(i)) answers[String(i)] = 2;
      else if (anxietyIdx.has(i)) answers[String(i)] = 1;
      else answers[String(i)] = 0;
    }

    const res = evaluateAssessment({
      scaleCode: "DASS-21",
      answers,
      durationSec: 90,
    });

    expect(res.totalScore).toBeNull();
    expect(res.persistedTotalScore).toBe(0);
    expect(res.riskLevel).toBe("HIGH");

    const dep = res.subScores.find((s) => s.key === "depression");
    const anx = res.subScores.find((s) => s.key === "anxiety");
    const str = res.subScores.find((s) => s.key === "stress");

    expect(dep?.rawScore).toBe(14);
    expect(dep?.score).toBe(28);
    expect(dep?.label).toBe("极重度");

    expect(anx?.rawScore).toBe(7);
    expect(anx?.score).toBe(14);
    expect(anx?.label).toBe("中度");

    expect(str?.rawScore).toBe(0);
    expect(str?.score).toBe(0);
    expect(str?.label).toBe("正常");
  });
});

describe("K10 / PHQ-15 / AIS 筛查临界值验证", () => {
  it("K10 应在 10-50 区间准确区分正常（19）、临界（20）与重度（30）", () => {
    const normal = evaluateAssessment({
      scaleCode: "K10",
      answers: makeAnswers([2, 2, 2, 2, 2, 2, 2, 2, 2, 1]),
      durationSec: 40,
    });
    expect(normal.totalScore).toBe(19);
    expect(normal.riskLevel).toBe("NONE");

    const cutoff = evaluateAssessment({
      scaleCode: "K10",
      answers: makeAnswers([2, 2, 2, 2, 2, 2, 2, 2, 3, 1]),
      durationSec: 40,
    });
    expect(cutoff.totalScore).toBe(20);
    expect(cutoff.riskLevel).toBe("LOW");
    expect(cutoff.triggeredRules).toContain("K10_CUTOFF_GTE_20");

    const severe = evaluateAssessment({
      scaleCode: "K10",
      answers: makeAnswers([3, 3, 3, 3, 3, 3, 3, 3, 4, 2]),
      durationSec: 40,
    });
    expect(severe.totalScore).toBe(30);
    expect(severe.riskLevel).toBe("HIGH");
    expect(severe.triggeredRules).toContain("K10_SEVERE_GTE_30");

    expect(() =>
      evaluateAssessment({
        scaleCode: "K10",
        answers: { "1": 0 },
        durationSec: 40,
      })
    ).toThrow(/分值非法/);
  });

  it("PHQ-15 应在 0-30 区间准确识别临界 >=10", () => {
    const normal = evaluateAssessment({
      scaleCode: "PHQ-15",
      answers: makeAnswers([1, 0, 1, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0]),
      durationSec: 60,
    });
    expect(normal.totalScore).toBe(4);
    expect(normal.riskLevel).toBe("NONE");

    const cutoff = evaluateAssessment({
      scaleCode: "PHQ-15",
      answers: makeAnswers([1, 1, 1, 0, 2, 1, 1, 0, 1, 0, 0, 1, 0, 1, 0]),
      durationSec: 60,
    });
    expect(cutoff.totalScore).toBe(10);
    expect(cutoff.riskLevel).toBe("MEDIUM");
    expect(cutoff.triggeredRules).toContain("PHQ15_CUTOFF_GTE_10");
  });

  it("AIS 应在 0-24 区间准确识别失眠临界 >=6", () => {
    const low = evaluateAssessment({
      scaleCode: "AIS",
      answers: makeAnswers([1, 1, 1, 1, 1, 0, 0, 0]),
      durationSec: 30,
    });
    expect(low.totalScore).toBe(5);
    expect(low.riskLevel).toBe("LOW");

    const insomnia = evaluateAssessment({
      scaleCode: "AIS",
      answers: makeAnswers([1, 1, 1, 1, 1, 1, 0, 0]),
      durationSec: 30,
    });
    expect(insomnia.totalScore).toBe(6);
    expect(insomnia.riskLevel).toBe("MEDIUM");
    expect(insomnia.triggeredRules).toContain("AIS_INSOMNIA_CUTOFF_GTE_6");
  });
});

describe("PCL-5 总分临界（>=31）与 DSM-5 四簇阳性规则", () => {
  it("总分 >= 31 但 C 簇未达阳性时仅触发总分临界", () => {
    // B(1-5): 2,2,2,2,2 (=10); C(6-7): 0,0 (=0 未阳性); D(8-14): 2,2,2,2,2,2,1 (=13); E(15-20): 2,2,2,1,1,0 (=8) => 总分 31
    const res = evaluateAssessment({
      scaleCode: "PCL-5",
      answers: makeAnswers([
        2, 2, 2, 2, 2,
        0, 0,
        2, 2, 2, 2, 2, 2, 1,
        2, 2, 2, 1, 1, 0,
      ]),
      durationSec: 120,
    });
    expect(res.totalScore).toBe(31);
    expect(res.riskLevel).toBe("MEDIUM");
    expect(res.triggeredRules).toContain("PCL5_CUTOFF_GTE_31");
    expect(res.triggeredRules).not.toContain("PCL5_DSM5_CLUSTERS_POSITIVE");
    expect(res.subScores.find((c) => c.key === "clusterC")?.positive).toBe(false);
  });

  it("总分 >= 31 且 B/C/D/E 四簇均阳性时判定为 HIGH", () => {
    // B: 1项>=2 (题1=3,其余1 => 7); C: 1项>=2 (题6=2,题7=1 => 3);
    // D: 2项>=2 (题8=3,题9=3,其余1 => 11); E: 2项>=2 (题15=3,题16=3,其余1 => 10) => 总分 31
    const res = evaluateAssessment({
      scaleCode: "PCL-5",
      answers: makeAnswers([
        3, 1, 1, 1, 1,
        2, 1,
        3, 3, 1, 1, 1, 1, 1,
        3, 3, 1, 1, 1, 1,
      ]),
      durationSec: 120,
    });
    expect(res.totalScore).toBe(31);
    expect(res.riskLevel).toBe("HIGH");
    expect(res.triggeredRules).toContain("PCL5_CUTOFF_GTE_31");
    expect(res.triggeredRules).toContain("PCL5_DSM5_CLUSTERS_POSITIVE");
    expect(res.subScores.every((c) => c.positive === true)).toBe(true);
  });
});

describe("RSES 反向计分与低自尊临界（<15）", () => {
  it("第 2,5,6,8,9 题反向计分应准确换算", () => {
    // 正向题[1,3,4,7,10]=3，反向题[2,5,6,8,9]=0 -> 全部得 3 分 => 满分 30
    const high = evaluateAssessment({
      scaleCode: "RSES",
      answers: makeAnswers([3, 0, 3, 3, 0, 0, 3, 0, 0, 3]),
      durationSec: 40,
    });
    expect(high.totalScore).toBe(30);
    expect(high.riskLevel).toBe("NONE");

    // 边界：正向全 2 (10分)，反向全 2 (每题 3-2=1 共 5分) => 总分 15（正常下限）
    const borderNormal = evaluateAssessment({
      scaleCode: "RSES",
      answers: makeAnswers([2, 2, 2, 2, 2, 2, 2, 2, 2, 2]),
      durationSec: 40,
    });
    expect(borderNormal.totalScore).toBe(15);
    expect(borderNormal.riskLevel).toBe("NONE");
    expect(borderNormal.validityFlags).toContain("STRAIGHT_LINING");

    // 低自尊：第 1 题改 1，总分 = 14 (<15)
    const lowSelfEsteem = evaluateAssessment({
      scaleCode: "RSES",
      answers: makeAnswers([1, 2, 2, 2, 2, 2, 2, 2, 2, 2]),
      durationSec: 40,
    });
    expect(lowSelfEsteem.totalScore).toBe(14);
    expect(lowSelfEsteem.riskLevel).toBe("MEDIUM");
    expect(lowSelfEsteem.triggeredRules).toContain("RSES_LOW_SELF_ESTEEM_LT_15");
  });
});

describe("MSPSS / WHO-5 / SWLS 均分、乘数与 7 档区间验证", () => {
  it("MSPSS 应准确计算重要他人/家庭/朋友三个分量表均分与总均分", () => {
    // 重要他人[1,2,5,10]=6，家庭[3,4,8,11]=4，朋友[6,7,9,12]=2 -> 总均分 = (24+16+8)/12 = 4.00
    const answers = makeAnswers([6, 6, 4, 4, 6, 2, 2, 4, 2, 6, 4, 2]);
    const res = evaluateAssessment({
      scaleCode: "MSPSS",
      answers,
      durationSec: 50,
    });

    expect(res.totalScore).toBe(4);
    expect(res.riskLevel).toBe("LOW");
    expect(res.subScores.find((s) => s.key === "significantOther")?.score).toBe(6);
    expect(res.subScores.find((s) => s.key === "family")?.score).toBe(4);
    expect(res.subScores.find((s) => s.key === "friends")?.score).toBe(2);
  });

  it("WHO-5 应执行原始分 ×4 换算为 0-100，并识别 <50 偏低", () => {
    const good = evaluateAssessment({
      scaleCode: "WHO-5",
      answers: makeAnswers([3, 3, 3, 2, 2]), // raw=13 -> 52
      durationSec: 20,
    });
    expect(good.rawTotalScore).toBe(13);
    expect(good.totalScore).toBe(52);
    expect(good.riskLevel).toBe("NONE");

    const low = evaluateAssessment({
      scaleCode: "WHO-5",
      answers: makeAnswers([3, 3, 2, 2, 2]), // raw=12 -> 48
      durationSec: 20,
    });
    expect(low.rawTotalScore).toBe(12);
    expect(low.totalScore).toBe(48);
    expect(low.riskLevel).toBe("MEDIUM");
    expect(low.triggeredRules).toContain("WHO5_LOW_WELLBEING_LT_50");
  });

  it("SWLS 应准确落入全部 7 档满意度区间", () => {
    const cases: Array<{ values: number[]; total: number; label: string }> = [
      { values: [1, 1, 2, 2, 2], total: 8, label: "非常不满意" },
      { values: [2, 2, 3, 3, 2], total: 12, label: "不满意" },
      { values: [3, 3, 4, 4, 3], total: 17, label: "略微不满意" },
      { values: [4, 4, 4, 4, 4], total: 20, label: "中性" },
      { values: [5, 5, 5, 4, 4], total: 23, label: "略微满意" },
      { values: [6, 6, 6, 5, 5], total: 28, label: "满意" },
      { values: [7, 7, 6, 6, 6], total: 32, label: "非常满意" },
    ];

    for (const c of cases) {
      const res = evaluateAssessment({
        scaleCode: "SWLS",
        answers: makeAnswers(c.values),
        durationSec: 20,
      });
      expect(res.totalScore).toBe(c.total);
      expect(res.severityLabel).toBe(c.label);
    }
  });
});

describe("AUDIT 特殊计分（9-10 题仅 0/2/4）与风险临界验证", () => {
  it("应拦截第 9、10 题的非法分值 1 或 3，并正确计算有害（>=8）与疑似依赖（>=20）", () => {
    expect(() =>
      evaluateAssessment({
        scaleCode: "AUDIT",
        answers: makeAnswers([0, 0, 0, 0, 0, 0, 0, 0, 1, 0]),
        durationSec: 40,
      })
    ).toThrow(/第 9 题分值非法/);

    expect(() =>
      evaluateAssessment({
        scaleCode: "AUDIT",
        answers: makeAnswers([0, 0, 0, 0, 0, 0, 0, 0, 0, 3]),
        durationSec: 40,
      })
    ).toThrow(/第 10 题分值非法/);

    const hazardous = evaluateAssessment({
      scaleCode: "AUDIT",
      answers: makeAnswers([2, 1, 1, 0, 0, 0, 0, 0, 2, 2]), // 总分 8
      durationSec: 40,
    });
    expect(hazardous.totalScore).toBe(8);
    expect(hazardous.riskLevel).toBe("MEDIUM");
    expect(hazardous.triggeredRules).toContain("AUDIT_HAZARDOUS_GTE_8");

    const dependence = evaluateAssessment({
      scaleCode: "AUDIT",
      answers: makeAnswers([3, 2, 2, 2, 2, 1, 2, 0, 2, 4]), // 总分 20
      durationSec: 40,
    });
    expect(dependence.totalScore).toBe(20);
    expect(dependence.riskLevel).toBe("HIGH");
    expect(dependence.triggeredRules).toContain("AUDIT_POSSIBLE_DEPENDENCE_GTE_20");
  });
});

describe("效度审计（INCOMPLETE / TOO_FAST / STRAIGHT_LINING）与徽章映射", () => {
  it("应准确触发 TOO_FAST、STRAIGHT_LINING 与 INCOMPLETE，且 <7 题量表不触发 STRAIGHT_LINING", () => {
    // PHQ-9 (9题): 耗时 13 < 13.5 -> TOO_FAST; 9题全选0 -> STRAIGHT_LINING
    const fastAndStraight = evaluateAssessment({
      scaleCode: "PHQ-9",
      answers: makeAnswers([0, 0, 0, 0, 0, 0, 0, 0, 0]),
      durationSec: 13,
    });
    expect(fastAndStraight.validityFlags).toContain("TOO_FAST");
    expect(fastAndStraight.validityFlags).toContain("STRAIGHT_LINING");

    // GAD-7 (7题): 6题选1、1题选2 (6/7=85.7% >= 85%) -> 触发 STRAIGHT_LINING；耗时 11 >= 10.5 不触发 TOO_FAST
    const borderStraight = evaluateAssessment({
      scaleCode: "GAD-7",
      answers: makeAnswers([1, 1, 1, 1, 1, 1, 2]),
      durationSec: 11,
    });
    expect(borderStraight.validityFlags).toEqual(["STRAIGHT_LINING"]);

    // GAD-7 (7题): 5题选1、2题选2 (5/7=71.4% < 85%) -> 不触发 STRAIGHT_LINING
    const nonStraight = evaluateAssessment({
      scaleCode: "GAD-7",
      answers: makeAnswers([1, 1, 1, 1, 1, 2, 2]),
      durationSec: 20,
    });
    expect(nonStraight.validityFlags).toEqual([]);

    // WHO-5 (5题 < 7): 全选 4 不触发 STRAIGHT_LINING
    const shortScale = evaluateAssessment({
      scaleCode: "WHO-5",
      answers: makeAnswers([4, 4, 4, 4, 4]),
      durationSec: 15,
    });
    expect(shortScale.validityFlags).toEqual([]);
  });

  it("mapRiskLevelToBadge 应严格完成 5 档到 3 档看板徽章映射", () => {
    expect(mapRiskLevelToBadge("CRITICAL")).toBe("URGENT");
    expect(mapRiskLevelToBadge("HIGH")).toBe("URGENT");
    expect(mapRiskLevelToBadge("MEDIUM")).toBe("WATCH");
    expect(mapRiskLevelToBadge("LOW")).toBe("NORMAL");
    expect(mapRiskLevelToBadge("NONE")).toBe("NORMAL");
  });
});
