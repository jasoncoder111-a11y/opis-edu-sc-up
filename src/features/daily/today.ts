"use client";
import { useMemo, useSyncExternalStore } from "react";
import { planDailyCards, seoulDate } from "@/domain/gamification/daily";
import type { Progress } from "@/domain/progress";
import type { Scenario } from "@/domain/scenario";

const noop = () => () => {};
/**
 * 학습일 = 서울 기준 오늘 (YYYY-MM-DD). 연속일(시뮬레이션 완료·3분 도전)·3분 도전 카드·오늘의 사건이
 * 모두 이 날짜를 쓴다 (T8.5: 예전에는 시뮬레이션 연속일만 기기 시간대였다).
 */
export const seoulToday = () => seoulDate(new Date());

/** 서울 기준 오늘 (YYYY-MM-DD). 서버 렌더링에서는 null, 브라우저에서 정한다 */
export function useSeoulToday(): string | null {
  return useSyncExternalStore(noop, seoulToday, () => null);
}

/** 오늘의 카드 계획 (아직 시작 전일 때 쓰는 목록. 시작하면 진도에 고정된 목록을 쓴다) */
export function useDailyPlan(
  today: string | null,
  progress: Progress,
  scenarios: Scenario[],
  /** 사건 id → 호기 (노형·발전소 선택에 따른 장면 카드 재정렬, T3.18) */
  eventUnits?: Readonly<Record<string, string>>,
): string[] {
  const { seed, reviews } = progress.challenge;
  const { notes, plantFocus } = progress;
  return useMemo(
    () => (today ? planDailyCards({ date: today, seed, scenarios, notes, reviews, plantFocus, eventUnits }) : []),
    [today, seed, scenarios, notes, reviews, plantFocus, eventUnits],
  );
}
