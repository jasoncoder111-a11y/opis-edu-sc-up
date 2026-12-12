/**
 * XP 규칙 (T5.1: 학습목표 달성 기반, 체류시간 보상 없음).
 * 수치는 초기값이며 파일럿 후 조정한다.
 */
export const XP_RULES = {
  firstCompletion: 50,
  perBestChoice: 20,
  replayCompletion: 10,
} as const;

export interface CompletionInput {
  bestChoices: number;
  firstTime: boolean;
}

export function xpForCompletion({ bestChoices, firstTime }: CompletionInput): number {
  if (!firstTime) return XP_RULES.replayCompletion;
  return XP_RULES.firstCompletion + Math.max(0, bestChoices) * XP_RULES.perBestChoice;
}
