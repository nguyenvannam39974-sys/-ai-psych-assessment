import { NextResponse } from "next/server";
import { ScaleCodeSchema, getScaleDefinition } from "@/engine";

/**
 * GET /api/scales/[code]
 * 返回单套量表的完整题目与逐题展开后的选项结构
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ code: string }> }
) {
  const { code: rawCode } = await context.params;
  const decoded = decodeURIComponent(rawCode).trim();
  const parsedCode = ScaleCodeSchema.safeParse(decoded);

  if (!parsedCode.success) {
    return NextResponse.json(
      { error: "SCALE_NOT_FOUND", message: `未找到量表：${decoded}` },
      { status: 404 }
    );
  }

  const scale = getScaleDefinition(parsedCode.data);
  const estimatedSec = Math.max(60, scale.itemCount * 10);

  return NextResponse.json({
    code: scale.code,
    name: scale.name,
    shortName: scale.shortName,
    category: scale.category,
    description: scale.description,
    timeframePrompt: scale.timeframePrompt,
    itemCount: scale.itemCount,
    hasTotalScore: scale.hasTotalScore,
    estimatedSec,
    estimatedMinutes: Math.max(1, Math.ceil(estimatedSec / 60)),
    cutoffNote: scale.cutoffNote,
    items: scale.items.map((item) => ({
      index: item.index,
      prompt: item.prompt,
      options: (item.options ?? scale.defaultOptions).map((opt) => ({
        value: opt.value,
        label: opt.label,
      })),
    })),
  });
}
