/**
 * "캐릭터 보이기" 설정 (기본 켜짐, 10_캐릭터_웅찌_적용계획 6절). 글자 크기·효과음처럼 이 기기 localStorage에만 저장한다.
 * 끄면 모든 웅찌가 사라지고 문구만 남는다. 저장소는 주입할 수 있어 브라우저 없이 테스트한다.
 */

export const MASCOT_KEY = "opis-edu:mascot:v1";

type KeyValueStore = Pick<Storage, "getItem" | "setItem">;

function browserStorage(): KeyValueStore | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null; // 사파리 개인정보 보호 모드 등
  }
}

/** 명시적으로 끈 경우에만 false (기본 켜짐) */
export function readMascotEnabled(storage: KeyValueStore | null = browserStorage()): boolean {
  try {
    return storage?.getItem(MASCOT_KEY) !== "off";
  } catch {
    return true;
  }
}

const listeners = new Set<() => void>();

export function writeMascotEnabled(on: boolean, storage: KeyValueStore | null = browserStorage()): void {
  try {
    storage?.setItem(MASCOT_KEY, on ? "on" : "off");
  } catch {
    // 저장 실패 시 이번 화면에만 반영된다
  }
  listeners.forEach((l) => l());
}

/** useSyncExternalStore용 구독 (같은 탭 변경 + 다른 탭 storage 이벤트) */
export function subscribeMascot(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => e.key === MASCOT_KEY && listener();
  if (typeof window !== "undefined") window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    if (typeof window !== "undefined") window.removeEventListener("storage", onStorage);
  };
}
