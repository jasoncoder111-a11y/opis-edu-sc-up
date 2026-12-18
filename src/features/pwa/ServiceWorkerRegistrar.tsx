"use client";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { SW_CACHE_PREFIX, SW_URL, swMode } from "./swMode";

const MODE = swMode({ nodeEnv: process.env.NODE_ENV, disabled: process.env.NEXT_PUBLIC_SW_DISABLED });

/** 끄기 스위치: 이 출처의 워커를 모두 해제하고 나라면 저장본을 지운다 */
async function unregisterAll() {
  const regs = await navigator.serviceWorker.getRegistrations();
  await Promise.all(regs.map((r) => r.unregister()));
  if ("caches" in window) {
    const names = await caches.keys();
    await Promise.all(names.filter((n) => n.startsWith(SW_CACHE_PREFIX)).map((n) => caches.delete(n)));
  }
}

/**
 * 서비스 워커 등록·해제와 "이 화면을 봤다" 알림 (T3.12). 화면에는 아무것도 그리지 않는다.
 * 클라이언트 화면 이동은 문서 요청이 아니어서 워커가 모르므로, 경로가 바뀔 때마다 알려 주면
 * 워커가 사건·시뮬레이션 화면만 골라 최근 3개씩 저장한다(public/sw.js).
 */
export function ServiceWorkerRegistrar() {
  const path = usePathname();

  useEffect(() => {
    if (MODE === "off" || !("serviceWorker" in navigator)) return;
    const run = MODE === "unregister" ? unregisterAll() : navigator.serviceWorker.register(SW_URL, { scope: "/", updateViaCache: "none" });
    run.catch(() => {
      /* 워커가 없어도 앱은 그대로 돈다 */
    });
  }, []);

  useEffect(() => {
    if (MODE !== "register" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.controller?.postMessage({ type: "visit", path });
  }, [path]);

  return null;
}
