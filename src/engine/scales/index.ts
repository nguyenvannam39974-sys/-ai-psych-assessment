import type { ScaleCode, ScaleDefinition } from "../types";
import {
  AIS_SCALE,
  DASS21_SCALE,
  GAD7_SCALE,
  K10_SCALE,
  PHQ15_SCALE,
  PHQ9_SCALE,
} from "./clinical-screening";
import {
  AUDIT_SCALE,
  MSPSS_SCALE,
  PCL5_SCALE,
  RSES_SCALE,
  SWLS_SCALE,
  WHO5_SCALE,
} from "./trauma-wellbeing-behavior";
import { SCL90_SCALE } from "./scl90";
import {
  BRS_SCALE,
  ERQ_SCALE,
  IPIP50_SCALE,
} from "./personality-resilience";
import {
  ASRS_SCALE,
  CBI_SCALE,
  ECR12_SCALE,
  GPS9_SCALE,
  SPIN_SCALE,
  ULS8_SCALE,
} from "./burnout-attention-social";
import { MDQ_SCALE, OCIR_SCALE } from "./specialized-clinical";
import { ASQ_SCALE, SASSV_SCALE, SCOFF_SCALE } from "./campus-blindspots";

/**
 * V1.5 统一上线的 27 套心理测评量表注册表
 * 严禁加入 MHT 等未核实版权的封闭量表；SCL-90 明确标注国内非商业试运行参考版。
 */
export const SCALE_REGISTRY: Readonly<Record<ScaleCode, ScaleDefinition>> = {
  // V1 首批 12 套
  "PHQ-9": PHQ9_SCALE,
  "GAD-7": GAD7_SCALE,
  "DASS-21": DASS21_SCALE,
  K10: K10_SCALE,
  "PHQ-15": PHQ15_SCALE,
  AIS: AIS_SCALE,
  "PCL-5": PCL5_SCALE,
  RSES: RSES_SCALE,
  MSPSS: MSPSS_SCALE,
  "WHO-5": WHO5_SCALE,
  SWLS: SWLS_SCALE,
  AUDIT: AUDIT_SCALE,
  // V1.5 首批扩容 12 套
  "SCL-90": SCL90_SCALE,
  "IPIP-50": IPIP50_SCALE,
  CBI: CBI_SCALE,
  "ASRS-v1.1": ASRS_SCALE,
  "GPS-9": GPS9_SCALE,
  SPIN: SPIN_SCALE,
  "ULS-8": ULS8_SCALE,
  ERQ: ERQ_SCALE,
  BRS: BRS_SCALE,
  "ECR-12": ECR12_SCALE,
  "OCI-R": OCIR_SCALE,
  MDQ: MDQ_SCALE,
  // Task 5F 校园场景补盲 3 套
  ASQ: ASQ_SCALE,
  "SAS-SV": SASSV_SCALE,
  SCOFF: SCOFF_SCALE,
};

export const SCALE_LIST: readonly ScaleDefinition[] = [
  // 综合临床与专项筛查
  SCL90_SCALE,
  ASQ_SCALE,
  OCIR_SCALE,
  MDQ_SCALE,
  // 情绪抑郁与焦虑
  PHQ9_SCALE,
  GAD7_SCALE,
  DASS21_SCALE,
  // 心理困扰与躯体症状
  K10_SCALE,
  PHQ15_SCALE,
  SCOFF_SCALE,
  // 睡眠与创伤应激
  AIS_SCALE,
  PCL5_SCALE,
  // 倦怠、专注与拖延
  CBI_SCALE,
  ASRS_SCALE,
  GPS9_SCALE,
  // 社交、孤独与亲密依恋
  SPIN_SCALE,
  ULS8_SCALE,
  ECR12_SCALE,
  // 人格特质、情绪调节与韧性
  IPIP50_SCALE,
  ERQ_SCALE,
  BRS_SCALE,
  // 自尊、幸福感与社会支持
  RSES_SCALE,
  MSPSS_SCALE,
  WHO5_SCALE,
  SWLS_SCALE,
  // 行为成瘾与风险筛查
  SASSV_SCALE,
  AUDIT_SCALE,
];

export function getScaleDefinition(code: ScaleCode): ScaleDefinition {
  return SCALE_REGISTRY[code];
}
