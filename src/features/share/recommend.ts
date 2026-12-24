/**
 * 동료 추천 (T5.6, 05_UXUI 5.5 "[ 동료에게 추천 ]"): 사건 상세 링크를 휴대폰 공유 창으로 보내고,
 * 공유 창이 없으면 링크를 복사한다. 서버·DB를 거치지 않는다.
 * 보내는 것은 OPIS 공개 사실(사건 제목)과 링크뿐 — 점수·XP·내 선택·이름은 넣지 않는다 (PRD 14 압박·비난 금지).
 */
import { SITE_NAME } from "@/features/brand/site";

export interface ShareData {
  title: string;
  text: string;
  url: string;
}

/** 사건 상세 주소. 공유 미리보기(사건별 opengraph-image)가 붙는 화면이라 시뮬레이션 대신 이곳으로 보낸다 */
export function recommendShare(event: { id: string; title: string }, origin: string): ShareData {
  const url = new URL(`/events/${encodeURIComponent(event.id)}`, origin).href;
  return {
    title: `${event.title} · ${SITE_NAME}`,
    text: `그 순간, 나라면 어떻게 했을까? 「${event.title}」 사건을 같이 판단해 봐요.`,
    url,
  };
}

export type ShareResult = "shared" | "copied" | "cancelled" | "failed";

/** 브라우저 기능 중 쓰는 것만 (테스트에서 가짜로 넘긴다) */
export interface ShareNavigator {
  share?: (data: ShareData) => Promise<void>;
  canShare?: (data: ShareData) => boolean;
  clipboard?: { writeText: (text: string) => Promise<void> };
}

/**
 * 공유 창 → (없거나 실패하면) 링크 복사. 사용자가 공유 창을 닫으면(AbortError) 복사로 넘어가지 않고 그대로 끝낸다.
 * 복사 문자열은 링크만 — 메신저에 붙여 넣으면 미리보기가 사건 사실을 보여 준다.
 */
export async function shareOrCopy(data: ShareData, nav: ShareNavigator): Promise<ShareResult> {
  if (nav.share && (!nav.canShare || nav.canShare(data))) {
    try {
      await nav.share(data);
      return "shared";
    } catch (e) {
      if (e instanceof Error && e.name === "AbortError") return "cancelled";
      // 그 밖의 실패(권한 등)는 복사로 넘어간다
    }
  }
  if (nav.clipboard?.writeText) {
    try {
      await nav.clipboard.writeText(data.url);
      return "copied";
    } catch {
      return "failed";
    }
  }
  return "failed";
}
