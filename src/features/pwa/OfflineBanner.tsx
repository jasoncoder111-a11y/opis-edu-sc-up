"use client";
import { useSyncExternalStore } from "react";
import { OFFLINE_BANNER_TEXT, readOnline, subscribeOnline } from "./onlineStatus";

/**
 * 오프라인 시 상단 회색 배너 (05_UXUI 7절, T3.12). 서버·첫 그림에서는 온라인으로 본다.
 * 알림 영역은 늘 두고 글자만 넣고 빼서 화면 읽기 프로그램이 바뀐 상태를 읽게 한다.
 */
export function OfflineBanner() {
  const online = useSyncExternalStore(subscribeOnline, () => readOnline(), () => true);
  return (
    <div role="status" className="sticky top-0 z-20">
      {!online && <p className="bg-line px-4 py-2 text-center text-caption text-ink">{OFFLINE_BANNER_TEXT}</p>}
    </div>
  );
}
