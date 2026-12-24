/**
 * 하루 한 번 알림 (T5.7, 03_PRD F-GAM-10·F-USR-03). 순수 함수만 둔다.
 *
 * 원칙
 * - 본인이 켤 때만 (기본 꺼짐). 브라우저 권한은 사용자가 [켜기]를 누른 순간에만 묻는다.
 * - 하루(Asia/Seoul) 최대 1회. 받을 시각(정시, 0~23시)은 사용자가 고른다 (야간 교대 고려, 05_UXUI 6절).
 *   "하루 1회"는 DB 함수 claim_daily_push가 보낼 사람의 last_sent_on을 먼저 오늘로 바꾼 뒤에만 보내는 것으로 지킨다
 *   (마이그레이션 20261212000033). 보내다 실패해도 그날은 다시 보내지 않는다 (덜 보내는 쪽으로 실패).
 * - 문구는 담담한 제안만: 손실 위협·연속일·마감 압박·느낌표 없음 (03_PRD 88행·200행 안티패턴).
 */
import type { JobMode } from "./scenario";

/** 한국은 일광절약시간이 없어 UTC+9 고정 (domain/gamification/daily.ts와 같다) */
const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

/** 처음 켤 때 미리 골라 두는 시각 (바꿀 수 있다) */
export const DEFAULT_NOTIFY_HOUR = 8;
export const NOTIFY_HOURS: readonly number[] = Array.from({ length: 24 }, (_, h) => h);

/** 기기 하나가 놓치면 알림이 사라지게 하는 시간(초). 늦게 켠 휴대폰에 한밤중 알림이 가지 않게 2시간으로 둔다 */
export const PUSH_TTL_SECONDS = 2 * 60 * 60;

/** 알림을 누르면 여는 곳: 3분 1장면 바로 시작 (F-GAM-10 행동) */
export const NOTIFY_URL = "/daily";

/** 주어진 시각의 서울 날짜(YYYY-MM-DD)와 시(0~23) */
export function seoulDayHour(now: Date): { day: string; hour: number } {
  const iso = new Date(now.getTime() + KST_OFFSET_MS).toISOString();
  return { day: iso.slice(0, 10), hour: Number(iso.slice(11, 13)) };
}

/** 폼·요청 값 → 0~23 정수, 아니면 null */
export function parseNotifyHour(raw: unknown): number | null {
  const n = typeof raw === "string" && raw.trim() !== "" ? Number(raw) : raw;
  return typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= 23 ? n : null;
}

/** 0 → "오전 0시", 8 → "오전 8시", 12 → "오후 12시", 21 → "오후 9시" */
export function hourLabel(hour: number): string {
  if (hour < 12) return `오전 ${hour}시`;
  return `오후 ${hour === 12 ? 12 : hour - 12}시`;
}

/**
 * 그날 보낼지 (DB claim_daily_push와 같은 규칙, 화면 설명·테스트용).
 * 켜져 있고, 지금 서울 시각이 고른 시와 같고, 오늘(서울) 아직 보내지 않았을 때만.
 */
export function isDue(s: { enabled: boolean; hour: number; lastSentOn: string | null }, now: Date): boolean {
  const { day, hour } = seoulDayHour(now);
  return s.enabled && s.hour === hour && (s.lastSentOn === null || s.lastSentOn < day);
}

// ── 문구 ─────────────────────────────────────────────────────────────

export interface PushMessage {
  title: string;
  body: string;
  url: string;
}

const TITLE = "나라면 ?!";

/** 직무별 담담한 제안 (작업 관련 추천, F-GAM-10). 날짜마다 돌아가며 하나 */
const BODIES: Record<JobMode | "any", readonly string[]> = {
  operator: [
    "운전 중 비슷한 상황이라면 어떻게 할까요? 오늘의 3분 도전이 준비돼 있어요.",
    "교대 전후로 한 장면 어떠세요? 오늘 카드 3장이 기다리고 있어요.",
  ],
  maintenance: [
    "작업 전에 비슷한 사건 한 장면 보고 가실래요? 3분이면 돼요.",
    "정비 현장에서 있었던 판단 하나, 오늘의 3분 도전에서 만나 보세요.",
  ],
  other: [
    "오늘의 사건 한 장면, 시간 날 때 3분만 판단해 보세요.",
    "현장에서 있었던 일, 나라면 어떻게 했을지 3분 도전에서 생각해 보세요.",
  ],
  any: [
    "오늘의 사건 한 장면, 시간 날 때 3분만 판단해 보세요.",
    "오늘 카드 3장이 준비돼 있어요. 편할 때 열어 보세요.",
  ],
};

/** 그날 보낼 문구. 같은 날·같은 직무면 같은 문구 (결정적) */
export function dailyMessage(jobMode: JobMode | null, day: string): PushMessage {
  const list = BODIES[jobMode ?? "any"];
  const n = Number(day.replace(/-/g, "")) || 0;
  return { title: TITLE, body: list[n % list.length], url: NOTIFY_URL };
}

/** 알림 문구에 쓰면 안 되는 표현 (손실 위협·압박·연속일·느낌표 강조). 테스트가 모든 문구를 이것으로 검사한다 */
const BANNED = [/사라/, /잃/, /끊/, /놓치/, /놓쳐/, /마지막/, /서둘/, /지금 바로/, /연속/, /🔥/, /경고/, /벌/, /![^?]|!$/];

export function isCalmWording(text: string): boolean {
  return !BANNED.some((r) => r.test(text));
}

/** 테스트용: 정의된 모든 본문 */
export const ALL_BODIES: readonly string[] = Object.values(BODIES).flat();

// ── 구독 ─────────────────────────────────────────────────────────────

/** 브라우저 PushSubscription.toJSON()에서 서버에 저장하는 값 */
export interface PushSubscriptionInput {
  endpoint: string;
  p256dh: string;
  auth: string;
}

const B64URL = /^[A-Za-z0-9_-]+={0,2}$/;

/**
 * 받는 푸시 서비스 (브라우저가 정하는 구독 주소의 호스트). 서버가 아무 주소로나 요청을 보내지 않게 이 목록만 받는다.
 * DB save_push_subscription(마이그레이션 033)도 같은 목록으로 검사한다 — 바꿀 때는 둘 다 바꾼다.
 * - Chrome·Edge(안드로이드 포함)·삼성 인터넷: fcm.googleapis.com
 * - Firefox: updates.push.services.mozilla.com
 * - Safari(macOS·iOS 홈 화면 앱): *.push.apple.com
 * - Windows의 Edge(WNS): *.notify.windows.com
 */
export const PUSH_HOSTS_EXACT: readonly string[] = ["fcm.googleapis.com", "updates.push.services.mozilla.com"];
export const PUSH_HOST_SUFFIXES: readonly string[] = [".push.apple.com", ".notify.windows.com"];

/** 구독 주소가 알려진 푸시 서비스인지: https, 사용자 정보·포트 없음, 호스트 정확히/접미사 일치 */
export function isKnownPushEndpoint(endpoint: string): boolean {
  // DB 검사와 같은 겉모양: 소문자 호스트 글자만, 바로 뒤에 경로
  if (endpoint.length > 1024 || !/^https:\/\/[a-z0-9.-]+\/[^\s]*$/.test(endpoint)) return false;
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return false;
  const host = url.hostname;
  return PUSH_HOSTS_EXACT.includes(host) || PUSH_HOST_SUFFIXES.some((suf) => host.endsWith(suf) && host.length > suf.length);
}

/** 클라이언트가 보낸 구독 → 검증된 값, 아니면 null (알려진 푸시 서비스 주소, 키는 base64url, 길이 제한은 DB 검사와 같다) */
export function parsePushSubscription(raw: unknown): PushSubscriptionInput | null {
  if (typeof raw !== "object" || raw === null) return null;
  const { endpoint, keys } = raw as { endpoint?: unknown; keys?: unknown };
  if (typeof endpoint !== "string" || !isKnownPushEndpoint(endpoint)) return null;
  if (typeof keys !== "object" || keys === null) return null;
  const { p256dh, auth } = keys as { p256dh?: unknown; auth?: unknown };
  if (typeof p256dh !== "string" || p256dh.length < 1 || p256dh.length > 200 || !B64URL.test(p256dh)) return null;
  if (typeof auth !== "string" || auth.length < 1 || auth.length > 100 || !B64URL.test(auth)) return null;
  return { endpoint, p256dh, auth };
}

/** 푸시 서비스 응답 → 결과. 404·410은 구독이 끝난 것이라 지운다 */
export function pushOutcome(statusCode: number | undefined): "sent" | "expired" | "failed" {
  if (statusCode !== undefined && statusCode >= 200 && statusCode < 300) return "sent";
  if (statusCode === 404 || statusCode === 410) return "expired";
  return "failed";
}

/** VAPID 공개 키(base64url) → 바이트 (pushManager.subscribe의 applicationServerKey) */
export function vapidKeyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const b64 = base64url.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(base64url.length / 4) * 4, "=");
  const bin = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
