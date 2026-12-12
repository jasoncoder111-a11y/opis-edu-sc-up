/** XP 카운트업 계산 (순수 함수). 05_UXUI 6절: XP는 결과 화면에서만 카운트업. */

/** 기본 카운트업 길이(ms). 보상 순간 모션은 짧게 (05_UXUI 2.3) */
export const COUNT_UP_MS = 900;

/** 처음엔 빠르게, 끝에서 부드럽게 멈춘다 */
export function easeOutCubic(t: number): number {
  const x = Math.min(Math.max(t, 0), 1);
  return 1 - (1 - x) ** 3;
}

/**
 * 경과 시간에 맞는 표시 값. 0에서 시작해 durationMs에 정확히 target에 닿는다.
 * 정수만 반환하고 target을 넘지 않는다. 길이가 0 이하이거나 target이 0 이하면 바로 target.
 */
export function countUpValue(target: number, elapsedMs: number, durationMs = COUNT_UP_MS): number {
  if (target <= 0 || durationMs <= 0 || elapsedMs >= durationMs) return target;
  if (elapsedMs <= 0) return 0;
  return Math.min(target, Math.round(target * easeOutCubic(elapsedMs / durationMs)));
}
