/**
 * XP 규칙 (T5.1: 학습목표 달성 기반, 체류시간 보상 없음).
 * 수치는 초기값이며 파일럿 후 조정한다.
 */
export const XP_RULES = {
  firstCompletion: 50,
  perBestChoice: 20,
  replayCompletion: 10,
  /** 하루 3분 도전 카드 1장 (T5.10) */
  dailyCard: 10,
  /** 그날 받은 도전 카드를 모두 마쳤을 때 한 번 */
  dailyComplete: 20,
} as const;

export interface CompletionInput {
  bestChoices: number;
  firstTime: boolean;
}

export function xpForCompletion({ bestChoices, firstTime }: CompletionInput): number {
  if (!firstTime) return XP_RULES.replayCompletion;
  return XP_RULES.firstCompletion + Math.max(0, bestChoices) * XP_RULES.perBestChoice;
}

/** 하루 3분 도전 카드 한 장의 XP. 그날 마지막 카드면 완주 보너스를 더한다 (정답 여부와 무관: 해설을 읽는 것이 목표) */
export function xpForDailyCard({ completesDay }: { completesDay: boolean }): number {
  return XP_RULES.dailyCard + (completesDay ? XP_RULES.dailyComplete : 0);
}

/** 도전 카드 n장을 모두 마친 날의 XP 합 (완료 화면 표시용) */
export function xpForDailyTotal(cards: number): number {
  return cards > 0 ? cards * XP_RULES.dailyCard + XP_RULES.dailyComplete : 0;
}
