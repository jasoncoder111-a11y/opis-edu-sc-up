/** 브라우저 온라인 상태 구독 (useSyncExternalStore용). 대상은 주입할 수 있어 브라우저 없이 시험한다 */

type Target = Pick<Window, "addEventListener" | "removeEventListener">;

export function subscribeOnline(listener: () => void, target: Target | null = typeof window === "undefined" ? null : window) {
  target?.addEventListener("online", listener);
  target?.addEventListener("offline", listener);
  return () => {
    target?.removeEventListener("online", listener);
    target?.removeEventListener("offline", listener);
  };
}

/** 알 수 없으면 온라인으로 본다 (배너를 잘못 띄우지 않게) */
export function readOnline(nav: { onLine?: boolean } | null = typeof navigator === "undefined" ? null : navigator): boolean {
  return nav?.onLine !== false;
}

export const OFFLINE_BANNER_TEXT = "오프라인 · 저장된 사건만 볼 수 있어요";
