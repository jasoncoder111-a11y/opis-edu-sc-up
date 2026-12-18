"use client";
import { useRef } from "react";
import { forgetThisDevice } from "./notificationActions";

/** 이 기기에서 알림 구독을 지운다 (best-effort, 최대 2초). 구독이 없거나 실패해도 그냥 넘어간다 */
async function dropPushSubscription(): Promise<void> {
  if (!("serviceWorker" in navigator)) return;
  const reg = await navigator.serviceWorker.getRegistration("/push/");
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return;
  await forgetThisDevice(sub.endpoint).catch(() => false);
  await sub.unsubscribe().catch(() => false);
}

/**
 * 나 > 계정의 [로그아웃] (T5.7). 로그아웃한 기기로 알림이 계속 가지 않게, 보내기 전에 이 기기의 알림 구독을 지운다.
 * 설정(켜짐·시각)과 다른 기기 구독은 그대로다. 실제 로그아웃은 그대로 /auth/signout 폼이 한다.
 */
export function SignOutButton() {
  const done = useRef(false);
  return (
    <form
      action="/auth/signout"
      method="post"
      onSubmit={(e) => {
        if (done.current) return;
        e.preventDefault();
        const form = e.currentTarget;
        const timeout = new Promise((r) => setTimeout(r, 2000));
        void Promise.race([dropPushSubscription().catch(() => undefined), timeout]).finally(() => {
          done.current = true;
          form.requestSubmit();
        });
      }}
    >
      <button type="submit" className="min-h-12 rounded-button border border-line px-4 text-caption">
        로그아웃
      </button>
    </form>
  );
}
