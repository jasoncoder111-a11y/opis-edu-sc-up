"use client";
import { useSyncExternalStore } from "react";
import { OFFLINE_BANNER_TEXT, readOnline, subscribeOnline } from "./onlineStatus";

/**
 * 오프라인 시 상단 회색 배너 (05_UXUI 7절, T3.12). 서버·첫 그림에서는 온라인으로 본다.
 * 온라인일 때는 아무것도 두지 않는다: 화면마다 하나뿐인 라이브 영역(배지 토스트 등, e2e/a11y)과 겹치지 않게.
 */
export function OfflineBanner() {
  const online = useSyncExternalStore(subscribeOnline, () => readOnline(), () => true);
  if (online) return null;
  return (
    <p role="status" className="sticky top-0 z-20 bg-line px-4 py-2 text-center text-caption text-ink">
      {OFFLINE_BANNER_TEXT}
    </p>
  );
}
