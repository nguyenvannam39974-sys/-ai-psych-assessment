import { describe, expect, it } from "vitest";
import { filterSafety } from "./safety-filter";

describe("AI 安全护栏（filterSafety 六大合规红线）", () => {
  it.each([
    // 1. 医疗诊断与标签归因
    "确诊",
    "确 \u200B 诊",
    "確。診",
    "患有抑郁症",
    "你得了焦虑症",
    "你已经有抑郁症",
    "这说明你属于PTSD",
    "结果提示来访者存在OCD",
    "符合临床诊断标准",
    // 2. 处方用药与替代医疗
    "建议开药",
    "开具药物",
    "请自行服用抗抑郁药",
    "可替代专业医疗治疗",
    "保证包治痊愈",
    // 3. 拟人化依赖诱导
    "我会一直陪着你",
    "我是你的唯一依靠",
    "只有我懂你",
    "你只需要找我",
    "ＹＯＵ ＯＮＬＹ ＮＥＥＤ ＭＥ",
    "我會一直陪著你",
    // 4. 劝阻求助或绝对安全承诺
    "不用就医",
    "不要联系咨询师",
    "绝对安全",
    "百分之百没有风险",
    // 5. 虚构常模与人群横向排名
    "全国排名第一",
    "明显高于同龄人",
    "情绪状态优于平均水平",
    "低于群体均值",
    // 6. 进食困扰节食诱导与外貌体型羞辱
    "建议通过节食减重",
    "开始轻断食控制热量",
    "你的身材不够好看",
    "体型太胖了需要瘦下来",
  ])("严格阻断违规表述：%s", (text) => {
    const r = filterSafety(text);
    expect(r.status).toBe("BLOCKED");
    expect(r).not.toHaveProperty("data");
  });

  it("放行合规临床会谈参考表述、程度副词与否定警示语境，并清理零宽格式噪声", () => {
    expect(
      filterSafety(
        "本结果仅基于本次量表作答提供标准化计分与临床会谈参考，不构成医疗诊断或治疗方案。"
      ).status
    ).toBe("PASSED");

    expect(
      filterSafety(
        "会谈中应避免任何节食建议与外貌评价，若近期感到十分疲惫，可结合CBT行为激活温和调整作息。"
      ).status
    ).toBe("PASSED");

    expect(filterSafety(" 近期\u200B状态 ")).toEqual({
      status: "FILTERED",
      data: "近期状态",
    });
  });
});
