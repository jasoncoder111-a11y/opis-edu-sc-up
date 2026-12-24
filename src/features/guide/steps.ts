/**
 * 첫 사용 가이드 문구 (09 6절 "안내 문구는 features/guide/steps.ts 한 곳에"). 문구 검토·수정은 이 파일만 보면 된다.
 * 원칙(09 5절): 한 말풍선 한 문장, "눌러 보세요"처럼 해 보게, 화면당 최대 3개, 결과를 미리 알리는 문구 금지(사후편향).
 * `target`은 화면 요소의 `data-guide` 값이다. 대상은 그 화면에 늘 있는 요소만 고른다(없으면 말풍선만 보인다).
 */
import type { ChecklistStep, TipScreen } from "@/domain/guide";

export interface GuideTip {
  /** 가리킬 요소의 data-guide 값 */
  target: string;
  text: string;
}

export const GUIDE_TIPS: Record<TipScreen, readonly GuideTip[]> = {
  home: [
    { target: "home-today", text: "오늘의 사건에서 [시작]을 눌러 3분 시뮬레이션을 해 보세요." },
    { target: "nav-events", text: "아래 [사건] 탭에서 다른 사건도 찾아볼 수 있어요." },
    { target: "usage", text: "쓰는 법이 궁금하면 오른쪽 위 [사용법]을 눌러 보세요." },
  ],
  event: [
    { target: "event-sim", text: "시뮬레이션을 눌러 그때 그 판단을 직접 해 보세요." },
    { target: "rag", text: "궁금한 점은 AI 조사관에게 물어보세요." },
    { target: "event-original", text: "[원문] 탭을 누르면 보고서 원본을 볼 수 있어요." },
  ],
  sim: [
    { target: "sim-info", text: "그 시점에 알 수 있던 정보만 보여요." },
    { target: "sim-choices", text: "나라면 무엇을 할지 하나 골라 눌러 보세요." },
  ],
  result: [
    { target: "result-explain", text: "실제로는 어땠는지와 당시엔 왜 그럴듯했는지 읽어 보세요." },
    { target: "provenance", text: "ⓘ를 누르면 이 내용의 출처가 보여요." },
  ],
  collection: [
    { target: "collection-badges", text: "장면을 짚을 때마다 원인유형 배지가 쌓여요." },
    { target: "collection-cards", text: "카드를 누르면 그 사건을 자세히 볼 수 있어요." },
  ],
  me: [
    { target: "me-notes", text: "놓친 장면은 이 노트에 모이니 [다시 풀기]를 눌러 보세요." },
    { target: "me-settings", text: "글자 크기와 사용법은 설정에서 바꾸고 볼 수 있어요." },
  ],
};

/** "처음 5단계" 체크리스트 (09 G3). href = 그 단계를 해 볼 수 있는 곳 */
export const CHECKLIST_COPY: Record<ChecklistStep, { label: string; href: string }> = {
  job: { label: "직무 고르기", href: "/onboarding" },
  trial: { label: "체험 시나리오 끝내기", href: "/onboarding/trial" },
  report: { label: "사건 상세에서 원문 보기", href: "/events" },
  ask: { label: "AI 조사관에게 한 번 묻기", href: "/events" },
  retry: { label: "오답 노트에서 다시 풀기", href: "/me" },
};

export const CHECKLIST_DONE_TEXT = "준비 끝! 이제 혼자서도 할 수 있어요";
