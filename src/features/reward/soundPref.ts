/**
 * 효과음 설정 (기본 꺼짐). 이 기기 localStorage에만 저장한다.
 * 저장소는 주입할 수 있어 브라우저 없이 테스트한다.
 */

export const SOUND_KEY = "opis-edu:sound:v1";

type KeyValueStore = Pick<Storage, "getItem" | "setItem">;

function browserStorage(): KeyValueStore | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null; // 사파리 개인정보 보호 모드 등
  }
}

/** 명시적으로 켠 경우에만 true (기본 꺼짐) */
export function readSoundEnabled(storage: KeyValueStore | null = browserStorage()): boolean {
  try {
    return storage?.getItem(SOUND_KEY) === "on";
  } catch {
    return false;
  }
}

const listeners = new Set<() => void>();

export function writeSoundEnabled(on: boolean, storage: KeyValueStore | null = browserStorage()): void {
  try {
    storage?.setItem(SOUND_KEY, on ? "on" : "off");
  } catch {
    // 저장 실패 시 설정만 반영되지 않는다
  }
  listeners.forEach((l) => l());
}

/** useSyncExternalStore용 구독 (같은 탭 변경 + 다른 탭 storage 이벤트) */
export function subscribeSound(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => e.key === SOUND_KEY && listener();
  if (typeof window !== "undefined") window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    if (typeof window !== "undefined") window.removeEventListener("storage", onStorage);
  };
}
