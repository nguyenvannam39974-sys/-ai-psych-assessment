import { NextResponse } from "next/server";
import { SCALE_LIST, type ScaleDefinition } from "@/engine";

/**
 * 9 个清晰的生活与临床场景分类（覆盖全部 27 套量表）
 */
const CATEGORY_LABELS: Readonly<Record<ScaleDefinition["category"], string>> = {
  COMPREHENSIVE_CLINICAL: "综合临床与专项筛查",
  DEPRESSION_ANXIETY: "情绪抑郁与焦虑",
  DISTRESS_SOMATIC: "心理困扰与躯体症状",
  SLEEP_TRAUMA: "睡眠与创伤应激",
  BURNOUT_ATTENTION: "倦怠、专注与拖延",
  SOCIAL_ATTACHMENT: "社交、孤独与亲密依恋",
  PERSONALITY_RESILIENCE: "人格特质、情绪调节与韧性",
  WELLBEING_SUPPORT: "自尊、幸福感与社会支持",
  SUBSTANCE: "行为成瘾与风险筛查",
};

const LICENSE_NOTICE_BY_CODE: Readonly<Record<string, string>> = {
  "PHQ-9": "公有领域免许可量表（Pfizer / Kroenke 等公开授权，可免费用于筛查与研究）。",
  "GAD-7": "公有领域免许可量表（Pfizer / Spitzer 等公开授权，可免费用于筛查与研究）。",
  "DASS-21": "公有领域免许可量表（Lovibond & Lovibond 公开授权，严禁合并计算总分）。",
  K10: "公开科研与公共卫生筛查量表（Kessler 等公开提供非商业公共筛查使用）。",
  "PHQ-15": "公有领域免许可量表（Pfizer / Kroenke 等公开授权，可免费用于筛查与研究）。",
  AIS: "公开发表睡眠筛查量表（Soldatos 等，可用于非商业教育与心理健康筛查）。",
  "PCL-5": "美国国家 PTSD 中心公有领域量表（Public Domain，免许可使用）。",
  RSES: "公有领域免许可量表（Morris Rosenberg Foundation 公开教育与研究授权）。",
  MSPSS: "公开学术免许可量表（Zimet 等授权非商业科研与教育筛查使用）。",
  "WHO-5": "世界卫生组织公开免许可量表（WHO 授权免费使用，原始分 ×4 换算）。",
  SWLS: "公有领域免许可量表（Ed Diener 等公开授权免费使用）。",
  AUDIT: "世界卫生组织公开免许可量表（WHO 授权免费用于公共卫生筛查）。",
};

/**
 * GET /api/scales
 * 返回 V1.5 全部 24 套心理测评量表元数据与场景分类
 */
export async function GET() {
  const scales = SCALE_LIST.map((scale) => {
    const estimatedSec = Math.max(60, scale.itemCount * 10);
    const estimatedMinutes = Math.max(1, Math.ceil(estimatedSec / 60));

    return {
      code: scale.code,
      name: scale.name,
      shortName: scale.shortName,
      category: scale.category,
      categoryLabel: CATEGORY_LABELS[scale.category],
      description: scale.description,
      timeframePrompt: scale.timeframePrompt,
      itemCount: scale.itemCount,
      hasTotalScore: scale.hasTotalScore,
      isPositiveScale: scale.isPositiveScale === true,
      isNonClinical: scale.isNonClinical === true,
      estimatedSec,
      estimatedMinutes,
      cutoffNote: scale.cutoffNote,
      licenseNotice:
        scale.licenseNotice ??
        LICENSE_NOTICE_BY_CODE[scale.code] ??
        "公有/免许可标准化心理量表，仅供心理咨询师专业评估与会谈参考，不构成医疗诊断。",
    };
  });

  return NextResponse.json({
    total: scales.length,
    categories: Object.entries(CATEGORY_LABELS).map(([key, label]) => ({
      key,
      label,
    })),
    disclaimer:
      "本系统量表均选用公有、免许可或非商业试运行参考版本，结果仅供心理咨询师专业评估参考，不构成医疗诊断。",
    scales,
  });
}
