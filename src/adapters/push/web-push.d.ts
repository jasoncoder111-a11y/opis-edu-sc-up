/**
 * web-push 4.x는 타입 정의를 싣지 않는다. 이 앱이 쓰는 부분(sendNotification·WebPushError)만 README 기준으로 적는다.
 * https://github.com/web-push-libs/web-push#sendnotificationpushsubscription-payload-options
 */
declare module "web-push" {
  export interface PushSubscription {
    endpoint: string;
    keys: { p256dh: string; auth: string };
  }
  export interface RequestOptions {
    vapidDetails?: { subject: string; publicKey: string; privateKey: string };
    /** 초 */
    TTL?: number;
    urgency?: "very-low" | "low" | "normal" | "high";
    topic?: string;
    /** 밀리초 (소켓 타임아웃) */
    timeout?: number;
  }
  export interface SendResult {
    statusCode: number;
    body: string;
    headers: Record<string, string>;
  }
  export class WebPushError extends Error {
    statusCode: number;
    body: string;
    endpoint: string;
  }
  export function sendNotification(
    subscription: PushSubscription,
    payload?: string | null,
    options?: RequestOptions,
  ): Promise<SendResult>;
}
