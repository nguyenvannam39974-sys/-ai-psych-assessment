const STORAGE_KEY = "psych_platform_anonymous_token_v1";

/**
 * 在浏览器端获取或持久化免登录 anonymousToken（仅客户端调用）
 */
export function getOrCreateAnonymousToken(): string {
  if (typeof window === "undefined") {
    return "";
  }
  try {
    const existing = window.localStorage.getItem(STORAGE_KEY);
    if (existing && existing.trim().length >= 8) {
      return existing.trim();
    }
    const generated =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? `anon-${crypto.randomUUID()}`
        : `anon-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    window.localStorage.setItem(STORAGE_KEY, generated);
    return generated;
  } catch {
    return `anon-session-${Date.now()}`;
  }
}

export function readAnonymousToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}
