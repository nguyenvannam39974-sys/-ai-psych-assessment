/**
 * 确定性心理量表计分与危机规则引擎入口
 *
 * 架构红线：
 * 1. 本目录（src/engine/）仅允许纯确定性规则计算与 Zod 校验。
 * 2. 严禁在本目录内调用任何 LLM / 外部推理服务。
 */

export {
  ENGINE_VERSION,
  INCOMPLETE_SEVERITY_LABEL,
  evaluateAssessment,
} from "./evaluator";
export {
  SCALE_LIST,
  SCALE_REGISTRY,
  getScaleDefinition,
} from "./scales";
export * from "./types";
