/**
 * 레벨업 알림 1회 (배지 토스트 1회와 같은 방식, badgeToastSeen.ts): 이미 알린 가장 높은 레벨 번호를 이 기기 localStorage에 둔다.
 * 학습 기록(Progress)·서버 동기화는 건드리지 않는다. 다른 기기에서 한 번 더 보일 수 있다.
 * 저장소는 주입할 수 있어 브라우저 없이 테스트한다.
 */
import type { LevelInfo } from "@/domain/gamification/level";

export const LEVEL_UP_SEEN_KEY = "opis-edu:level-up-seen:v1";

type KeyValueStore = Pick<Storage, "getItem" | "setItem">;

function browserStorage(): KeyValueStore | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

function readSeen(storage: KeyValueStore | null): number {
  try {
    const v: unknown = JSON.parse(storage?.getItem(LEVEL_UP_SEEN_KEY) ?? "0");
    return typeof v === "number" && Number.isFinite(v) ? v : 0;
  } catch {
    return 0;
  }
}

/** 올라간 레벨이 이 기기에서 아직 알리지 않은 레벨보다 높을 때만 돌려주고, 알린 것으로 기록한다 */
export function takeUnseenLevel(
  up: LevelInfo | null,
  storage: KeyValueStore | null = browserStorage(),
): LevelInfo | null {
  if (!up) return null;
  if (up.level <= readSeen(storage)) return null;
  try {
    storage?.setItem(LEVEL_UP_SEEN_KEY, JSON.stringify(up.level));
  } catch {
    // 저장 실패 시 다음에 한 번 더 보일 뿐이다
  }
  return up;
}
