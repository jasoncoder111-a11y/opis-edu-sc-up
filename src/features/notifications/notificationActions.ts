"use server";
import { refresh } from "next/cache";
import { notificationSettings, pushPublicKey } from "@/composition.server";
import { parseNotifyHour, parsePushSubscription } from "@/domain/notification";

/** 켜기: 이 기기 구독 저장 + 하루 한 번 켬. 준비 안 됨·로그인 전·값 오류면 false */
export async function enableNotifications(subscription: unknown, hour: unknown): Promise<boolean> {
  const sub = parsePushSubscription(subscription);
  const h = parseNotifyHour(hour);
  if (!notificationSettings || !pushPublicKey() || !sub || h === null) return false;
  const ok = await notificationSettings.enable(sub, h);
  if (ok) refresh();
  return ok;
}

/** 끄기: 하루 한 번 끔 + 이 기기 구독 삭제 (다른 기기 구독은 꺼진 동안 보내지 않는다) */
export async function disableNotifications(endpoint: unknown): Promise<boolean> {
  if (!notificationSettings) return false;
  const ep = typeof endpoint === "string" && endpoint.length <= 1024 ? endpoint : null;
  const ok = await notificationSettings.disable(ep);
  if (ok) refresh();
  return ok;
}

/** 받을 시각 바꾸기 (켜져 있을 때). 오늘 이미 받았으면 바꿔도 오늘은 다시 오지 않는다 */
export async function setNotificationHour(hour: unknown): Promise<boolean> {
  const h = parseNotifyHour(hour);
  if (!notificationSettings || h === null) return false;
  const ok = await notificationSettings.setHour(h);
  if (ok) refresh();
  return ok;
}

/** 로그아웃 직전: 이 기기 구독만 지운다 (설정과 다른 기기는 그대로). 실패해도 로그아웃은 막지 않는다 */
export async function forgetThisDevice(endpoint: unknown): Promise<boolean> {
  if (!notificationSettings || typeof endpoint !== "string" || endpoint.length > 1024) return false;
  return notificationSettings.forgetDevice(endpoint);
}
