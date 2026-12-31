/**
 * 个案访谈前测多量表连续作答会话状态（仅存于当前标签页 sessionStorage，关闭窗口自动清除）
 */
export interface PacketSessionState {
  studentNo: string;
  consentShareToTeacher: boolean;
  confirmed: boolean;
  completedMap: Record<string, { assessmentId: string; submittedAt: string }>;
}

const PREFIX = "psych_packet_session:";

function getKey(batchCode: string): string {
  return `${PREFIX}${batchCode.trim()}`;
}

export function loadPacketSession(batchCode: string): PacketSessionState | null {
  if (typeof window === "undefined" || !batchCode.trim()) return null;
  try {
    const raw = window.sessionStorage.getItem(getKey(batchCode));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PacketSessionState>;
    return {
      studentNo: typeof parsed.studentNo === "string" ? parsed.studentNo : "",
      consentShareToTeacher: parsed.consentShareToTeacher === true,
      confirmed: parsed.confirmed === true,
      completedMap:
        parsed.completedMap && typeof parsed.completedMap === "object"
          ? parsed.completedMap
          : {},
    };
  } catch {
    return null;
  }
}

export function savePacketSession(
  batchCode: string,
  state: PacketSessionState
): void {
  if (typeof window === "undefined" || !batchCode.trim()) return;
  try {
    window.sessionStorage.setItem(getKey(batchCode), JSON.stringify(state));
  } catch {
    // 忽略隐私模式或存储受限错误
  }
}

export function markPacketScaleCompleted(
  batchCode: string,
  scaleCode: string,
  assessmentId: string
): void {
  const prev = loadPacketSession(batchCode) ?? {
    studentNo: "",
    consentShareToTeacher: false,
    confirmed: true,
    completedMap: {},
  };
  savePacketSession(batchCode, {
    ...prev,
    completedMap: {
      ...prev.completedMap,
      [scaleCode]: {
        assessmentId,
        submittedAt: new Date().toISOString(),
      },
    },
  });
}
