/**
 * 배지 획득 토스트 1회 (05_UXUI 6절): 이미 알린 배지 등급을 이 기기 localStorage에 둔다.
 * 학습 기록(Progress)·서버 동기화는 건드리지 않는다. 다른 기기에서 한 번 더 보일 수 있다.
 * 저장소는 주입할 수 있어 브라우저 없이 테스트한다.
 */
import type { EarnedTier } from "@/domain/gamification/badges";

export const BADGE_TOAST_SEEN_KEY = "opis-edu:badge-toast-seen:v1";

type KeyValueStore = Pick<Storage, "getItem" | "setItem">;

function browserStorage(): KeyValueStore | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

const keyOf = (e: EarnedTier) => `${e.badge.code}:${e.tier.tier}`;

function readSeen(storage: KeyValueStore | null): string[] {
  try {
    const v: unknown = JSON.parse(storage?.getItem(BADGE_TOAST_SEEN_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((k): k is string => typeof k === "string") : [];
  } catch {
    return [];
  }
}

/** 아직 알리지 않은 등급만 돌려주고, 돌려준 것은 알린 것으로 기록한다 */
export function takeUnseenTiers(
  earned: EarnedTier[],
  storage: KeyValueStore | null = browserStorage(),
): EarnedTier[] {
  if (earned.length === 0) return [];
  const seen = readSeen(storage);
  const fresh = earned.filter((e) => !seen.includes(keyOf(e)));
  if (fresh.length === 0) return [];
  try {
    storage?.setItem(BADGE_TOAST_SEEN_KEY, JSON.stringify([...seen, ...fresh.map(keyOf)]));
  } catch {
    // 저장 실패 시 다음에 한 번 더 보일 뿐이다
  }
  return fresh;
}
