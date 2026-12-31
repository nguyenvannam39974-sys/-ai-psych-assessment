/**
 * 受控 AI 服务层入口（V1.5 深度报告引擎）
 * 职责：确定性事实适配、受限 JSON Prompt 构建、OpenAI-Compatible / 本地确定性模板调用及禁用词护栏。
 * 架构红线：禁止承担确定性量表计分职责。
 */

export * from "./safety-filter";
export * from "./templates";
export * from "./client";

export {
  CRISIS,
  DeepCrisisReportSchema,
  DeepEngineFactsSchema,
  DeepPersonalReportSchema,
  DeepReportSchema,
  DeepTeacherReportSchema,
  INTERVIEW_STAGES,
  LegacyDeepTeacherReportSchema,
  countDeepReportChars,
  countDeepTeacherReportChars,
} from "./deep-report-schema";
export type {
  DeepCrisisReport,
  DeepEngineFacts,
  DeepEngineInput,
  DeepPersonalFacts,
  DeepPersonalReport,
  DeepReport,
  DeepTeacherFacts,
  DeepTeacherReport,
  LegacyDeepTeacherReport,
} from "./deep-report-schema";
export {
  DEEP_SYSTEM_PROMPT,
  buildDeepReportPrompt,
  verifyDeepReportNumbers,
  verifyLegacyDeepTeacherReport,
} from "./deep-prompts";
export type { DeepVerification, LegacyTeacherVerification } from "./deep-prompts";
export {
  DEEP_PROMPT_VERSION,
  FACTOR_MEASURE_DESCRIPTIONS,
  LEGACY_DEEP_PROMPT_VERSIONS,
  adaptEvaluationToDeepFacts,
} from "./deep-adapter";
export { buildDeterministicDeepMockJson } from "./deep-mock";
