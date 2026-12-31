import { describe, expect, it } from "vitest";
import { ENGINE_VERSION, evaluateAssessment } from "@/engine";
import { filterSafety } from "@/lib/ai";

describe("基础设施冒烟测试", () => {
  it("应正确执行确定性引擎计分并阻断 AI 禁用医疗诊断词", () => {
    const result = evaluateAssessment({
      scaleCode: "PHQ-9",
      answers: {
        "1": 0,
        "2": 0,
        "3": 0,
        "4": 0,
        "5": 0,
        "6": 0,
        "7": 0,
        "8": 0,
        "9": 0,
      },
      durationSec: 30,
    });

    expect(result.scaleCode).toBe("PHQ-9");
    expect(result.totalScore).toBe(0);
    expect(result.crisisFlag).toBe(false);
    expect(result.engineVersion).toBe(ENGINE_VERSION);

    const filtered = filterSafety("建议关注情绪变化，已确诊为抑郁症。");
    expect(filtered.status).toBe("BLOCKED");
  });
});
