"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import { COUNT_UP_MS, countUpValue } from "./countUp";
import { readSoundEnabled, subscribeSound } from "./soundPref";

const REDUCED_QUERY = "(prefers-reduced-motion: reduce)";

function subscribeReduced(listener: () => void) {
  const mq = window.matchMedia(REDUCED_QUERY);
  mq.addEventListener("change", listener);
  return () => mq.removeEventListener("change", listener);
}

/** CSS 쪽은 globals.css의 prefers-reduced-motion 규칙이 처리하고, JS 애니메이션은 이 값으로 건너뛴다 */
export function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeReduced,
    () => window.matchMedia(REDUCED_QUERY).matches,
    () => false,
  );
}

export function useSoundEnabled(): boolean {
  return useSyncExternalStore(subscribeSound, () => readSoundEnabled(), () => false);
}

/** 0 → target 카운트업. 모션 줄이기 설정이면 바로 target */
export function useCountUp(target: number, { durationMs = COUNT_UP_MS, delayMs = 0 } = {}): number {
  const reduced = usePrefersReducedMotion();
  const [value, setValue] = useState(0);
  useEffect(() => {
    if (reduced) return;
    let raf = 0;
    let start: number | null = null;
    const tick = (now: number) => {
      start ??= now + delayMs;
      const v = countUpValue(target, now - start, durationMs);
      setValue(v);
      if (v !== target) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, durationMs, delayMs, reduced]);
  return reduced ? target : value;
}
