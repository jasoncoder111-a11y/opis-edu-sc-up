/**
 * 글자 크기 3단계 (05_UXUI 2.2·7절). 이 기기 localStorage에만 저장하고,
 * <html data-font-size>로 루트 글자 크기를 바꿔 rem 기반 글자·간격이 함께 커진다.
 * 저장소·문서 루트는 주입할 수 있어 브라우저 없이 테스트한다.
 */

export const FONT_SIZE_KEY = "opis-edu:font-size:v1";

export const FONT_SIZES = [
  { value: "base", label: "보통" },
  { value: "large", label: "크게" },
  { value: "xlarge", label: "아주 크게" },
] as const;

export type FontSize = (typeof FONT_SIZES)[number]["value"];

export const DEFAULT_FONT_SIZE: FontSize = "base";

type KeyValueStore = Pick<Storage, "getItem" | "setItem">;
type Root = { dataset: DOMStringMap };

function browserStorage(): KeyValueStore | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null; // 사파리 개인정보 보호 모드 등
  }
}

function browserRoot(): Root | null {
  return typeof document === "undefined" ? null : document.documentElement;
}

export function isFontSize(v: unknown): v is FontSize {
  return FONT_SIZES.some((s) => s.value === v);
}

/** 저장값이 없거나 알 수 없으면 보통 */
export function readFontSize(storage: KeyValueStore | null = browserStorage()): FontSize {
  try {
    const v = storage?.getItem(FONT_SIZE_KEY);
    return isFontSize(v) ? v : DEFAULT_FONT_SIZE;
  } catch {
    return DEFAULT_FONT_SIZE;
  }
}

export function applyFontSize(size: FontSize, root: Root | null = browserRoot()): void {
  if (root) root.dataset.fontSize = size;
}

const listeners = new Set<() => void>();

export function writeFontSize(
  size: FontSize,
  storage: KeyValueStore | null = browserStorage(),
  root: Root | null = browserRoot(),
): void {
  try {
    storage?.setItem(FONT_SIZE_KEY, size);
  } catch {
    // 저장 실패 시 이번 화면에만 반영된다
  }
  applyFontSize(size, root);
  listeners.forEach((l) => l());
}

/** useSyncExternalStore용 구독 (같은 탭 변경 + 다른 탭 storage 이벤트) */
export function subscribeFontSize(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key !== FONT_SIZE_KEY) return;
    applyFontSize(readFontSize());
    listener();
  };
  if (typeof window !== "undefined") window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    if (typeof window !== "undefined") window.removeEventListener("storage", onStorage);
  };
}

/**
 * 첫 그림 전에 <head>에서 실행해 깜빡임 없이 저장된 크기를 적용한다 (루트 레이아웃).
 * 알 수 없는 값·저장소 오류면 아무것도 하지 않아 기본(보통)으로 보인다.
 */
export const FONT_SIZE_INIT_SCRIPT = `try{var s=localStorage.getItem(${JSON.stringify(FONT_SIZE_KEY)});if(${JSON.stringify(
  FONT_SIZES.map((s) => s.value),
)}.indexOf(s)>-1)document.documentElement.dataset.fontSize=s}catch(e){}`;
