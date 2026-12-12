/** 로그인 후 돌아갈 경로. 외부 주소로 보내지 않도록 같은 사이트의 상대 경로만 허용한다. */
export function safeNextPath(next: string | null | undefined, fallback = "/"): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.includes("\\")) return fallback;
  return next;
}
