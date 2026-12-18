import { authReader } from "@/composition.server";
import { SESSION_MARKER_ATTR, sessionMarkerValue } from "./swMode";

/**
 * 오프라인 저장(T3.12)용 세션 표시. 서비스 워커는 이 값이 "1"(로그인)·"local"(로컬 모드)인 사건·시뮬레이션 화면만 저장하고,
 * "0"(비로그인)이거나 표시가 없으면 세션이 끊긴 것으로 보고 저장본을 모두 지운다(public/sw.js).
 * 세션을 읽으므로 Suspense 안에서 쓴다. 화면에는 보이지 않는다.
 */
export async function SessionMarker() {
  const user = authReader ? await authReader.currentUser() : null;
  return <span hidden {...{ [SESSION_MARKER_ATTR]: sessionMarkerValue(authReader !== null, user !== null) }} />;
}
