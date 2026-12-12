/**
 * 도감 "새 카드" 1회 강조: 도감을 마지막으로 본 시각을 이 기기 localStorage에 둔다.
 * 학습 기록(Progress)·서버 동기화는 건드리지 않는다. 강조가 다른 기기에서 한 번 더 보일 수 있다.
 */

export const COLLECTION_SEEN_KEY = "opis-edu:collection-seen:v1";

/** 마지막으로 본 뒤 얻은 카드 id. 처음 보는 경우(lastSeenAt 없음)엔 가진 카드 모두 */
export function newlyEarnedIds(
  collection: Record<string, { acquiredAt: string }>,
  lastSeenAt: string | null,
): Set<string> {
  const seen = lastSeenAt ? Date.parse(lastSeenAt) : Number.NaN;
  const ids = Object.entries(collection)
    .filter(([, c]) => {
      if (Number.isNaN(seen)) return true;
      const at = Date.parse(c.acquiredAt);
      return Number.isNaN(at) || at > seen;
    })
    .map(([id]) => id);
  return new Set(ids);
}

const listeners = new Set<() => void>();

export function readCollectionSeen(): string | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage.getItem(COLLECTION_SEEN_KEY);
  } catch {
    return null;
  }
}

/** 도감을 떠날 때 부른다. 보는 동안에는 강조를 유지하기 위해서다. */
export function markCollectionSeen(nowIso: string): void {
  try {
    window.localStorage.setItem(COLLECTION_SEEN_KEY, nowIso);
  } catch {
    return;
  }
  listeners.forEach((l) => l());
}

export function subscribeCollectionSeen(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
