/** 로그인 후 돌아갈 경로. 외부 주소로 보내지 않도록 같은 사이트의 상대 경로만 허용한다.
 * URL 해석 때 탭·줄바꿈은 지워져 "/\t/호스트"가 "//호스트"가 되므로 제어문자도 막는다. */
export function safeNextPath(next: string | null | undefined, fallback = "/"): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || /[\\\u0000-\u001f]/.test(next)) return fallback;
  return next;
}
