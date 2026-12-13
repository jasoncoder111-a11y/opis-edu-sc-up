"use client";
import { useMemo, useSyncExternalStore } from "react";
import { planDailyCards, seoulDate } from "@/domain/gamification/daily";
import type { Progress } from "@/domain/progress";
import type { Scenario } from "@/domain/scenario";

const noop = () => () => {};
const seoulToday = () => seoulDate(new Date());

/** 서울 기준 오늘 (YYYY-MM-DD). 서버 렌더링에서는 null, 브라우저에서 정한다 */
export function useSeoulToday(): string | null {
  return useSyncExternalStore(noop, seoulToday, () => null);
}

/** 오늘의 카드 계획 (아직 시작 전일 때 쓰는 목록. 시작하면 진도에 고정된 목록을 쓴다) */
export function useDailyPlan(today: string | null, progress: Progress, scenarios: Scenario[]): string[] {
  const { seed, reviews } = progress.challenge;
  const notes = progress.notes;
  return useMemo(
    () => (today ? planDailyCards({ date: today, seed, scenarios, notes, reviews }) : []),
    [today, seed, scenarios, notes, reviews],
  );
}
