/**
 * 캐릭터 '웅찌' 배치 규칙 (10_캐릭터_웅찌_적용계획 4절, 05_UXUI 6-1절). 순수 함수만.
 * 화면·상황 → 자세(이미지 id)와 크기. "넣지 않는 곳"(4.5)은 항상 null.
 * 한 화면에 웅찌는 하나: 화면마다 이 함수가 하나만 돌려준다.
 * 이미지는 저장소에 두지 않는다 — 비공개 Storage 버킷 `mascot`에 있고 `/api/mascot/<id>`로 로그인 사용자에게만 내준다.
 */

/** 버킷 `mascot`의 파일 이름(확장자 .webp 제외). 자세 20 + 표정 10 + 테마 10 */
export const MASCOT_IDS = [
  // 자세: 01 손흔들며 인사 … 20 참여를 유도하는 자세 (공식 목록 순서)
  "po_01", "po_02", "po_03", "po_04", "po_05", "po_06", "po_07", "po_08", "po_09", "po_10", "po_11", "po_12", "po_13", "po_14", "po_15", "po_16", "po_17", "po_18", "po_19", "po_20",
  // 표정: 웃음, 화남, 윙크, 눈물, 부끄, 궁금, 놀람, 감동, 피곤, 신남
  "fe_01", "fe_02", "fe_03", "fe_04", "fe_05", "fe_06", "fe_07", "fe_08", "fe_09", "fe_10",
  // 테마: 엠블럼형, 해외/전시용, 안전/신뢰, 에너지 절약, 에너지 충전(힐링), 축하, 여름휴가, 겨울/연말, 채용/성장, 여행
  "ds_01", "ds_02", "ds_03", "ds_04", "ds_05", "ds_06", "ds_07", "ds_08", "ds_09", "ds_10",
] as const;

export type MascotId = (typeof MASCOT_IDS)[number];

export function isMascotId(v: unknown): v is MascotId {
  return typeof v === "string" && (MASCOT_IDS as readonly string[]).includes(v);
}

/** 공식 이름 → 파일 id (쓰는 것만) */
export const POSE = {
  wave: "po_01", // 손흔들며 인사
  sit: "po_03", // 앉아있기
  jump: "po_04", // 점프하기
  observe: "po_08", // 관찰
  board: "po_09", // 폼보드
  hug: "po_11", // 허그
  energy: "po_13", // 에너지 폭발
  thumbsUp: "po_14", // 엄지 척
  bow: "po_15", // 고개숙여 인사
  peek: "po_16", // 빼꼼
  heart: "po_17", // 하트
  listen: "po_18", // 경청하는 자세
  invite: "po_20", // 참여를 유도하는 자세
  moved: "fe_08", // 표정: 감동
  recharge: "ds_05", // 테마: 에너지 충전(힐링)
} as const satisfies Record<string, MascotId>;

export type MascotSize = "S" | "M" | "L";

/**
 * 작고 앙증맞게: 주인공이 아니라 문구 옆 포인트. S 줄 옆(제목·한 줄 안내) · M 빈 상태·카드 머리 · L 완료 축하·빈 도감·404.
 * 원본(가로 95~190px)보다 작아 고해상도 화면에서도 흐려지지 않는다. CSS px
 */
export const MASCOT_PX: Record<MascotSize, number> = { S: 32, M: 48, L: 80 };

export interface MascotPlacement {
  pose: MascotId;
  size: MascotSize;
}

export type MascotSituation =
  | { screen: "home"; hour: number; guideComplete?: boolean }
  | { screen: "onboarding"; step?: "trial" }
  | { screen: "library"; resultCount: number }
  | { screen: "eventSummary" }
  | { screen: "collection"; owned: number }
  | { screen: "me"; notes: number }
  | { screen: "settings" }
  | { screen: "sim"; phase: "intro" | "scene" | "feedback" | "done"; rare?: boolean }
  | { screen: "daily"; phase: "card" | "result" | "done" | "empty" }
  | { screen: "team"; state: "ready" | "signedOut" | "noTeam" | "error"; reached?: boolean }
  | { screen: "rag"; view: "idle" | "answer" | "limit" | "login" | "error" }
  | { screen: "notFound" }
  | { screen: "serverError" }
  | { screen: "admin" };

/** 밤 교대(22시~6시 전)에는 앉아있기, 그 밖에는 손흔들며 인사 */
export function isNightShift(hour: number): boolean {
  return hour >= 22 || hour < 6;
}

export function mascotFor(s: MascotSituation): MascotPlacement | null {
  switch (s.screen) {
    case "home":
      // "처음 5단계"를 다 끝낸 완료 안내(09 G3)가 보이는 동안은 인사 대신 그 카드에 에너지 폭발 하나만
      if (s.guideComplete) return { pose: POSE.energy, size: "M" };
      return { pose: isNightShift(s.hour) ? POSE.sit : POSE.wave, size: "S" };
    case "onboarding":
      // 체험 시나리오 시작 전(09 G1)은 고개숙여 인사, 직무·노형 고르기는 참여를 유도하는 자세
      return { pose: s.step === "trial" ? POSE.bow : POSE.invite, size: "M" };
    case "library":
      // 결과가 있으면 목록에 집중 (빈 결과에서만)
      return s.resultCount === 0 ? { pose: POSE.observe, size: "M" } : null;
    case "eventSummary":
      return { pose: POSE.board, size: "S" };
    case "collection":
      return s.owned === 0 ? { pose: POSE.peek, size: "L" } : null;
    case "me":
      return { pose: s.notes > 0 ? POSE.listen : POSE.thumbsUp, size: "M" };
    case "settings":
      return { pose: POSE.listen, size: "M" };
    case "sim":
      // 판단하는 순간(시작 전·장면·결과 시트)에는 없다. 완료 화면에서만
      if (s.phase !== "done") return null;
      return { pose: s.rare ? POSE.moved : POSE.jump, size: "L" };
    case "daily":
      // 카드 풀이·해설(오답 포함)에는 없다. 완료 화면에서만
      return s.phase === "done" ? { pose: POSE.thumbsUp, size: "M" } : null;
    case "team":
      if (s.state === "ready") return { pose: s.reached ? POSE.heart : POSE.hug, size: "S" };
      if (s.state === "error") return { pose: POSE.sit, size: "M" };
      return null;
    case "rag":
      // AI 답변 옆에는 두지 않는다 (웅찌가 답하는 것처럼 보이지 않게). 하루 한도 안내에만
      // 에너지 충전 그림은 가로로 넓어 S에서는 알아보기 어렵다 → M
      return s.view === "limit" ? { pose: POSE.recharge, size: "M" } : null;
    case "notFound":
      return { pose: POSE.peek, size: "L" };
    case "serverError":
      // 10 계획 4.4 "서버 장애·잠시 후 다시": 앉아있기(쉬었다 다시). 오류를 탓하는 표정은 쓰지 않는다
      return { pose: POSE.sit, size: "M" };
    case "admin":
      return null;
  }
}
