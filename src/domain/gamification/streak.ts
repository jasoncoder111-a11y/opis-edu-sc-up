/**
 * 연속일·휴식권 (T5.2: 끊김 벌칙 없음).
 * - 같은 날 다시 학습: 변화 없음
 * - 다음 날 학습: +1
 * - 하루만 비었고 휴식권이 있으면: 휴식권 1개 사용하고 이어감
 * - 그 외: 1일부터 다시 (경고·벌칙 없음)
 * - 7일 연속마다 휴식권 1개 (최대 2개)
 */
export interface Streak {
  current: number;
  best: number;
  lastActive: string | null; // YYYY-MM-DD
  restTokens: number;
}

export const MAX_REST_TOKENS = 2;
export const emptyStreak: Streak = { current: 0, best: 0, lastActive: null, restTokens: 0 };

export function daysBetween(a: string, b: string): number {
  const ms = Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`);
  return Math.round(ms / 86_400_000);
}

export interface StreakUpdate {
  streak: Streak;
  usedRestToken: boolean;
}

export function recordActivity(s: Streak, today: string): StreakUpdate {
  if (s.lastActive === today) return { streak: s, usedRestToken: false };
  const gap = s.lastActive ? daysBetween(s.lastActive, today) : Infinity;
  let current: number;
  let restTokens = s.restTokens;
  let usedRestToken = false;
  if (gap === 1) current = s.current + 1;
  else if (gap === 2 && restTokens > 0) {
    current = s.current + 1;
    restTokens -= 1;
    usedRestToken = true;
  } else current = 1;
  if (current > 0 && current % 7 === 0) restTokens = Math.min(MAX_REST_TOKENS, restTokens + 1);
  return {
    streak: { current, best: Math.max(s.best, current), lastActive: today, restTokens },
    usedRestToken,
  };
}
