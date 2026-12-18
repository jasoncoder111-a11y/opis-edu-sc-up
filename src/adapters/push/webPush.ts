/** Web Push 보내기 (T5.7). 키는 ./env.ts의 vapidEnv()로 읽는다 */
import { sendNotification, WebPushError } from "web-push";
import { PUSH_TTL_SECONDS, type PushMessage, type PushSubscriptionInput } from "@/domain/notification";
import type { VapidEnv } from "./env";

/** 응답 코드를 돌려준다 (네트워크 오류 등 코드가 없으면 undefined) */
export function webPushSender(vapid: VapidEnv) {
  return async (sub: PushSubscriptionInput, message: PushMessage): Promise<number | undefined> => {
    try {
      const res = await sendNotification(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
        JSON.stringify(message),
        { vapidDetails: vapid, TTL: PUSH_TTL_SECONDS, urgency: "normal", topic: "daily", timeout: 10_000 },
      );
      return res.statusCode;
    } catch (e) {
      return e instanceof WebPushError ? e.statusCode : undefined;
    }
  };
}
