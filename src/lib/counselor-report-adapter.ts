import { filterSafety } from "@/lib/ai/safety-filter";
import type { ClinicalProfessionalReport } from "@/components/counselor/CounselorAssessmentDetailView";

/**
 * 临床结果视图纯确定性去角色化/去校园化兜底映射表：
 * - 严格仅在已通过 verifyDeepReportNumbers() 全字段安全护栏后的文本上执行；
 * - 兜底清除历史记录或外部模型偶发输出的“心理老师、班主任、辅导员、学校、校园、学生、宿舍、课堂、作业、监护人”等不合适角色代词；
 * - 绝不触碰任何数字、原题干（highItemOriginals[].itemText）或临床安全边界词；
 * - 适配后再次经 filterSafety() 复核，若任一替换导致非 PASSED 则原样回退已验证原文（fail-safe）。
 */
const COUNSELOR_TERM_REPLACEMENTS: readonly [RegExp, string][] = [
  [/学校心理老师/g, "专业评估"],
  [/心理老师/g, "专业评估"],
  [/学校心理中心/g, "专业心理支持"],
  [/心理辅导室/g, "面谈环境"],
  [/学校危机干预流程/g, "安全核查与应急处置流程"],
  [/校园与家校协同支持/g, "循证干预方向与支持系统协同"],
  [/家校协同/g, "支持系统协同"],
  [/联系班主任并通知监护人/g, "核实紧急联系人或重要支持人"],
  [/联系班主任或监护人/g, "核实紧急联系人或重要支持人"],
  [/通知班主任和家长/g, "核实紧急联系人或重要支持人"],
  [/联系家长或监护人/g, "征得同意后核实紧急联系人或重要支持人"],
  [/通知监护人/g, "核实紧急支持联系人"],
  [/告知监护人/g, "核实紧急支持联系人"],
  [/监护人/g, "紧急支持联系人"],
  [/通知班主任/g, "协调现实支持资源"],
  [/班主任/g, "重要支持联系人"],
  [/辅导员/g, "重要支持联系人"],
  [/教务处/g, "相关支持机构"],
  [/校医室/g, "常规医学门诊"],
  [/校医/g, "常规医学门诊"],
  [/校园生活节奏/g, "日常生活节奏"],
  [/校园学习与生活/g, "日常工作学习与生活"],
  [/校园与家庭生活/g, "日常生活与家庭互动"],
  [/校园与家庭感受/g, "日常工作学习与家庭感受"],
  [/友好包容的校园氛围/g, "安全、接纳且非评判的日常支持氛围"],
  [/校园氛围/g, "日常支持氛围"],
  [/校园生活/g, "日常生活"],
  [/校园支持/g, "现实支持资源"],
  [/校园场景/g, "现实生活场景"],
  [/校园环境/g, "日常环境"],
  [/校园观察/g, "临床观察"],
  [/校园活动/g, "日常活动"],
  [/校园内/g, "日常环境中"],
  [/在校园中/g, "在日常生活中"],
  [/在校园/g, "在日常生活中"],
  [/校园/g, "日常环境"],
  [/校内/g, "日常"],
  [/在校/g, "在日常"],
  [/学校与家庭/g, "工作生活与家庭"],
  [/学校资源/g, "现实支持资源"],
  [/学校/g, "日常环境"],
  [/课堂注意力/g, "日常专注力"],
  [/课堂表现/g, "日常功能表现"],
  [/课堂互动/g, "日常人际互动"],
  [/课堂/g, "日常工作或学习场合"],
  [/上课走神/g, "日常事务中注意力分散"],
  [/上课/g, "日常工作或学习"],
  [/宿舍室友/g, "同住者或身边人"],
  [/宿舍作息/g, "居家作息"],
  [/宿舍/g, "居住环境"],
  [/室友/g, "同住者"],
  [/同学们/g, "身边同伴或同事"],
  [/同学关系/g, "同伴或同事关系"],
  [/同学/g, "同伴或同事"],
  [/家长会/g, "家庭沟通场合"],
  [/学业或校园/g, "工作学习或日常"],
  [/学业\/工作/g, "工作与日常"],
  [/学业工作/g, "工作与日常"],
  [/学业压力/g, "工作或现实压力"],
  [/学业表现/g, "社会功能与日常表现"],
  [/学业任务/g, "日常工作或生活任务"],
  [/学业评定依据/g, "医疗诊断结论"],
  [/学业/g, "工作或日常事务"],
  [/缺课/g, "缺勤或回避日常事务"],
  [/逃课/g, "缺勤或回避日常事务"],
  [/晚自习/g, "晚间专注时段"],
  [/期末考试/g, "重要考核或阶段性高压节点"],
  [/考试压力/g, "考核或现实压力"],
  [/课业负担/g, "工作与生活负荷"],
  [/课业/g, "日常事务"],
  [/作业/g, "日常任务"],
  [/班级/g, "所在群体"],
  [/该生/g, "受评者"],
  [/(?<![大中小学])学生/g, "受评者"],
  [/初访/g, "会谈"],
];

/**
 * 检验临床输出文本是否仍残留不合适角色或校园身份词（供专项验收测试与质量审计调用）
 */
export const CAMPUS_RESIDUAL_PATTERN =
  /心理老师|班主任|辅导员|教务处|家校|校医院|学校心理|心理中心|校园|宿舍|室友|家长会|期末考试|课业负担|该生|缺课|逃课|晚自习|校医|师长/;

/**
 * 对单段已审文本做去角色化/去校园化等价映射，并经 filterSafety() 二次确认
 */
export function adaptTextToCounselorPerspective(text: string): string {
  if (!text) return text;
  let adapted = text;
  for (const [pattern, replacement] of COUNSELOR_TERM_REPLACEMENTS) {
    adapted = adapted.replace(pattern, replacement);
  }
  if (adapted === text) return text;
  const safety = filterSafety(adapted);
  if (safety.status === "BLOCKED") {
    return text;
  }
  return adapted;
}

/**
 * 将已通过 verifyDeepReportNumbers() 的深度报告做最后一道客观化兜底清理：
 * - 完整保留所有确定性字段与 highItemOriginals[].itemText 可信原题干不做改动；
 * - 彻底清除任何残留的校园/老师/学生/班主任角色词。
 */
export function adaptTeacherReportForCounselor(
  report: ClinicalProfessionalReport
): ClinicalProfessionalReport {
  return {
    ...report,
    riskFocus: report.riskFocus.map(adaptTextToCounselorPerspective),
    referralCriteria: report.referralCriteria.map(
      adaptTextToCounselorPerspective
    ),
    ...(report.caseOverview !== undefined
      ? { caseOverview: adaptTextToCounselorPerspective(report.caseOverview) }
      : {}),
    ...(report.factorInterpretations !== undefined
      ? {
          factorInterpretations: report.factorInterpretations.map((fi) => ({
            ...fi,
            whatItMeasures: adaptTextToCounselorPerspective(fi.whatItMeasures),
            campusObservation: adaptTextToCounselorPerspective(
              fi.campusObservation
            ),
            hypothesisToVerify: adaptTextToCounselorPerspective(
              fi.hypothesisToVerify
            ),
          })),
        }
      : {}),
    ...(report.factorPatterns !== undefined
      ? {
          factorPatterns: report.factorPatterns.map((pat) => ({
            ...pat,
            prompt: adaptTextToCounselorPerspective(pat.prompt),
          })),
        }
      : {}),
    ...(report.highItemOriginals !== undefined
      ? {
          highItemOriginals: report.highItemOriginals.map((orig) => ({
            ...orig,
            itemText: orig.itemText,
            ...(orig.interviewFocus !== undefined
              ? {
                  interviewFocus: adaptTextToCounselorPerspective(
                    orig.interviewFocus
                  ),
                }
              : {}),
          })),
        }
      : {}),
    ...(report.protectiveResources !== undefined
      ? {
          protectiveResources: report.protectiveResources.map((res) => ({
            ...res,
            text: adaptTextToCounselorPerspective(res.text),
          })),
        }
      : {}),
    questions: report.questions.map((q) => ({
      ...q,
      focus: adaptTextToCounselorPerspective(q.focus),
      question: adaptTextToCounselorPerspective(q.question),
      ...(q.purpose !== undefined
        ? { purpose: adaptTextToCounselorPerspective(q.purpose) }
        : {}),
      ...(q.watchFor !== undefined
        ? { watchFor: adaptTextToCounselorPerspective(q.watchFor) }
        : {}),
    })),
    ...(report.followUpPlan !== undefined
      ? {
          followUpPlan: {
            immediateActions: report.followUpPlan.immediateActions.map(
              adaptTextToCounselorPerspective
            ),
            campusSupport: report.followUpPlan.campusSupport.map(
              adaptTextToCounselorPerspective
            ),
            referralTriggers: report.followUpPlan.referralTriggers.map(
              adaptTextToCounselorPerspective
            ),
          },
        }
      : {}),
    ...(report.limitationsAndRetest !== undefined
      ? {
          limitationsAndRetest: {
            retestWindow: adaptTextToCounselorPerspective(
              report.limitationsAndRetest.retestWindow
            ),
            validityNote: adaptTextToCounselorPerspective(
              report.limitationsAndRetest.validityNote
            ),
            nonDiagnosticNote: adaptTextToCounselorPerspective(
              report.limitationsAndRetest.nonDiagnosticNote
            ),
          },
        }
      : {}),
  };
}
