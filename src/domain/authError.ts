/**
 * Supabase 인증 오류를 서버 로그용 한 줄로 만든다.
 * 화면에는 원인을 보이지 않으므로(초대·계정 존재 여부 노출 방지) 원인은 서버 로그(Vercel)로만 남긴다.
 * 메일 주소·토큰처럼 사람이나 로그인 링크를 가리킬 수 있는 값은 남기지 않는다.
 */
export function describeAuthError(error: unknown): string {
  if (!error || typeof error !== "object") return `unknown=${String(error)}`;
  const e = error as { name?: unknown; status?: unknown; code?: unknown; message?: unknown };
  const parts: string[] = [];
  if (typeof e.name === "string") parts.push(`name=${e.name}`);
  if (typeof e.status === "number") parts.push(`status=${e.status}`);
  if (typeof e.code === "string") parts.push(`code=${e.code}`);
  if (typeof e.message === "string") parts.push(`message=${redact(e.message).slice(0, 200)}`);
  return parts.join(" ") || "unknown";
}

function redact(text: string): string {
  return text
    .replace(/[^\s@]+@[^\s@]+/g, "<email>")
    .replace(/[A-Za-z0-9_-]{24,}/g, "<token>");
}

/** 주소에서 온 로그인 링크 종류(type)를 서버 로그용으로. 짧은 영문 소문자만 남긴다 (줄바꿈 등으로 기록 줄을 꾸며 넣지 못하게, T8.4) */
export function logSafeOtpType(type: string | null): string {
  if (!type) return "none";
  return /^[a-z_]{1,20}$/.test(type) ? type : "invalid";
}
