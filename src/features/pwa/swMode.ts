/**
 * 서비스 워커 등록 여부 (T3.12, 04_TRD 10절). 순수 함수라 브라우저 없이 시험한다.
 * - 운영 빌드에서만 등록한다(개발 서버의 HMR·캐시와 섞이지 않게).
 * - NEXT_PUBLIC_SW_DISABLED=1(또는 true)이면 끄기 스위치: 이미 깔린 워커를 해제하고 저장본을 지운다.
 */

/** public/sw.js의 CACHE_PREFIX와 같아야 한다 (sw.test.ts가 확인) */
export const SW_CACHE_PREFIX = "naramyeon-";
export const SW_URL = "/sw.js";

export type SwMode = "register" | "unregister" | "off";

export function swMode(env: { nodeEnv: string | undefined; disabled: string | undefined }): SwMode {
  const flag = (env.disabled ?? "").trim().toLowerCase();
  if (flag === "1" || flag === "true") return "unregister";
  return env.nodeEnv === "production" ? "register" : "off";
}

/** 화면 HTML의 세션 표시 속성 (public/sw.js SESSION_ATTR와 같아야 한다, sw.test.ts가 확인) */
export const SESSION_MARKER_ATTR = "data-naramyeon-session";

/** "local" 로컬 모드(사용자별 내용 없음) · "1" 로그인 · "0" 비로그인 */
export function sessionMarkerValue(supabaseMode: boolean, signedIn: boolean): "local" | "1" | "0" {
  if (!supabaseMode) return "local";
  return signedIn ? "1" : "0";
}
