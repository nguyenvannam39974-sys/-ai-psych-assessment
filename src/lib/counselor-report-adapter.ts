import { filterSafety } from "@/lib/ai/safety-filter";
import type { ClinicalProfessionalReport } from "@/components/counselor/CounselorAssessmentDetailView";

/**
 * 咨询师同僚视角纯确定性去校园化词汇与场景映射表（Task 6B-R1 深度升级）：
 * - 严格仅在已通过 verifyDeepReportNumbers() 全字段安全护栏后的文本上执行；
 * - 覆盖成年职场、家庭照护与普通个体咨询场景，彻底清除无据的学校、班主任、辅导员、课堂、宿舍、考试、监护人默认假设；
 * - 绝不触碰任何数字、原题干（highItemOriginals[].itemText）或临床安全边界词；
 * - 适配后再次经 filterSafety() 复核，若任一替换导致非 PASSED 则原样回退已验证原文（fail-safe）。
 */
const COUNSELOR_TERM_REPLACEMENTS: readonly [RegExp, string][] = [
  [/学校心理老师/g, "心理咨询师"],
  [/心理老师/g, "心理咨询师"],
  [/学校心理中心/g, "心理咨询机构"],
  [/心理辅导室/g, "心理咨询室"],
  [/学校危机干预流程/g, "个体咨询危机评估与安全计划流程"],
  [/校园与家校协同支持/g, "循证干预方向与支持系统协同"],
  [/家校协同/g, "重要支持系统协同"],
  [/联系班主任并通知监护人/g, "结合危机预案联系紧急联系人或重要他人"],
  [/联系班主任或监护人/g, "结合危机预案联系紧急联系人或重要他人"],
  [/通知班主任和家长/g, "结合危机预案联系紧急联系人或重要他人"],
  [/联系家长或监护人/g, "结合危机预案征得同意后联系紧急联系人或重要他人"],
  [/通知监护人/g, "联系经确认的紧急支持人（未成年人依法联系监护人）"],
  [/告知监护人/g, "联系经确认的紧急支持人（未成年人依法联系监护人）"],
  [/监护人/g, "紧急联系人（如属未成年人则依法联系监护人）"],
  [/通知班主任/g, "协调紧急支持资源"],
  [/班主任/g, "重要支持联系人"],
  [/辅导员/g, "重要支持联系人"],
  [/教务处/g, "相关支持机构"],
  [/校园生活节奏/g, "日常生活节奏"],
  [/校园学习与生活/g, "日常工作学习与生活"],
  [/校园与家庭生活/g, "日常生活与家庭互动"],
  [/校园与家庭感受/g, "日常工作学习与家庭感受"],
  [/友好包容的校园氛围/g, "安全、接纳且非评判的咨询与生活支持氛围"],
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
  [/学校/g, "所在机构或社区"],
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
  [/期末考试/g, "重要考核或阶段性高压节点"],
  [/考试压力/g, "考核或现实压力"],
  [/课业负担/g, "工作与生活负荷"],
  [/课业/g, "日常事务"],
  [/作业/g, "日常任务"],
  [/班级/g, "所在群体"],
  [/该生/g, "来访者"],
  [/(?<![大中小学])学生/g, "来访者"],
  [/初访/g, "会谈"],
];

/**
 * 检验咨询师视角文本是否仍残留无据校园身份词（供专项验收测试与质量审计调用）
 */
export const CAMPUS_RESIDUAL_PATTERN =
  /班主任|学校心理老师|学校心理中心|家校协同|教务处|辅导员|宿舍|室友|家长会|期末考试|课业负担|该生|缺课|校园氛围/;

/**
 * 对单段已审文本做去校园化称谓与场景词等价映射，并经 filterSafety() 二次确认
 */
export function adaptTextToCounselorPerspective(text: string): string {
  if (!text) return text;
  let adapted = text;
  for (const [pattern, replacement] of COUNSELOR_TERM_REPLACEMENTS) {
    adapted = adapted.replace(pattern, replacement);
  }
  if (adapted === text) return text;
  // 二次安全兜底：确保映射后绝不触发任何安全词拦截
  const safety = filterSafety(adapted);
  if (safety.status === "BLOCKED") {
    return text;
  }
  return adapted;
}

/**
 * 将已通过 verifyDeepReportNumbers() 的深度报告适配为心理咨询师专业同僚视角：
 * - 完整保留所有确定性字段与 highItemOriginals[].itemText 可信原题干不做改动；
 * - 彻底清除校园/学生/班主任/监护人默认假设，适配成年职场、家庭照护及通用个体咨询场景。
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
            // 严守可信题库边界：itemText 原题干绝对不改一字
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
