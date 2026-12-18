import { describe, expect, it } from "vitest";
import {
  ALL_BODIES,
  dailyMessage,
  hourLabel,
  isCalmWording,
  isDue,
  isKnownPushEndpoint,
  NOTIFY_URL,
  parseNotifyHour,
  parsePushSubscription,
  pushOutcome,
  seoulDayHour,
  vapidKeyBytes,
} from "./notification";

describe("서울 날짜·시", () => {
  it("UTC 15시는 서울 다음 날 0시", () => {
    expect(seoulDayHour(new Date("2026-12-18T15:00:00Z"))).toEqual({ day: "2026-12-19", hour: 0 });
  });
  it("UTC 14:59는 서울 같은 날 23시", () => {
    expect(seoulDayHour(new Date("2026-12-18T14:59:59Z"))).toEqual({ day: "2026-12-18", hour: 23 });
  });
  it("UTC 0시는 서울 9시", () => {
    expect(seoulDayHour(new Date("2026-12-18T00:30:00Z"))).toEqual({ day: "2026-12-18", hour: 9 });
  });
});

describe("하루 한 번 (시간대 지정)", () => {
  const at8 = new Date("2026-12-17T23:10:00Z"); // 서울 12-18 08:10
  it("켜져 있고 고른 시이며 오늘 안 보냈으면 보낸다", () => {
    expect(isDue({ enabled: true, hour: 8, lastSentOn: null }, at8)).toBe(true);
    expect(isDue({ enabled: true, hour: 8, lastSentOn: "2026-12-17" }, at8)).toBe(true);
  });
  it("오늘 이미 보냈으면 같은 날 다시 보내지 않는다 (시각을 바꿔도)", () => {
    expect(isDue({ enabled: true, hour: 8, lastSentOn: "2026-12-18" }, at8)).toBe(false);
    const at21 = new Date("2026-12-18T12:00:00Z"); // 서울 21시
    expect(isDue({ enabled: true, hour: 21, lastSentOn: "2026-12-18" }, at21)).toBe(false);
  });
  it("다른 시각·꺼짐이면 보내지 않는다", () => {
    expect(isDue({ enabled: true, hour: 9, lastSentOn: null }, at8)).toBe(false);
    expect(isDue({ enabled: false, hour: 8, lastSentOn: null }, at8)).toBe(false);
  });
  it("자정을 넘기면 다음 날로 센다 (야간 교대 0시)", () => {
    const midnight = new Date("2026-12-18T15:05:00Z"); // 서울 12-19 00:05
    expect(isDue({ enabled: true, hour: 0, lastSentOn: "2026-12-18" }, midnight)).toBe(true);
  });
});

describe("시 입력", () => {
  it("0~23 정수만", () => {
    expect(parseNotifyHour("0")).toBe(0);
    expect(parseNotifyHour(23)).toBe(23);
    expect(parseNotifyHour("24")).toBeNull();
    expect(parseNotifyHour("-1")).toBeNull();
    expect(parseNotifyHour("7.5")).toBeNull();
    expect(parseNotifyHour("")).toBeNull();
    expect(parseNotifyHour(null)).toBeNull();
  });
  it("오전·오후 표시", () => {
    expect(hourLabel(0)).toBe("오전 0시");
    expect(hourLabel(8)).toBe("오전 8시");
    expect(hourLabel(12)).toBe("오후 12시");
    expect(hourLabel(21)).toBe("오후 9시");
  });
});

describe("문구", () => {
  it("모든 본문이 손실 위협·압박 없는 담담한 문구", () => {
    expect(ALL_BODIES.length).toBeGreaterThan(0);
    for (const b of ALL_BODIES) expect(isCalmWording(b), b).toBe(true);
  });
  it("금지 표현을 걸러낸다", () => {
    expect(isCalmWording("연속일이 사라져요!")).toBe(false);
    expect(isCalmWording("오늘 놓치면 기록이 끊겨요")).toBe(false);
    expect(isCalmWording("지금 바로 시작하세요!")).toBe(false);
    expect(isCalmWording("오늘의 3분 도전이 준비돼 있어요.")).toBe(true);
  });
  it("직무별, 같은 날은 같은 문구, 누르면 3분 도전으로", () => {
    const a = dailyMessage("maintenance", "2026-12-18");
    expect(a).toEqual(dailyMessage("maintenance", "2026-12-18"));
    expect(a.url).toBe(NOTIFY_URL);
    expect(a.body).toMatch(/작업|정비/);
    expect(dailyMessage(null, "2026-12-18").body).not.toBe("");
    expect(dailyMessage("operator", "2026-12-18").body).not.toBe(dailyMessage("operator", "2026-12-19").body);
  });
});

describe("구독 검증", () => {
  const ok = { endpoint: "https://fcm.googleapis.com/fcm/send/abc", keys: { p256dh: "BPx_-1", auth: "a-b_c" } };
  it("https 주소와 base64url 키만", () => {
    expect(parsePushSubscription(ok)).toEqual({ endpoint: ok.endpoint, p256dh: "BPx_-1", auth: "a-b_c" });
    expect(parsePushSubscription({ ...ok, endpoint: "http://fcm.googleapis.com/fcm/send/abc" })).toBeNull();
    expect(parsePushSubscription({ ...ok, endpoint: `https://fcm.googleapis.com/${"a".repeat(1100)}` })).toBeNull();
    expect(parsePushSubscription({ ...ok, keys: { p256dh: "a b", auth: "x" } })).toBeNull();
    expect(parsePushSubscription({ ...ok, keys: { p256dh: "a", auth: "" } })).toBeNull();
    expect(parsePushSubscription({ endpoint: ok.endpoint })).toBeNull();
    expect(parsePushSubscription(null)).toBeNull();
  });
});

describe("알려진 푸시 서비스 주소만", () => {
  it.each([
    "https://fcm.googleapis.com/fcm/send/abc:def",
    "https://updates.push.services.mozilla.com/wpush/v2/gAAA",
    "https://web.push.apple.com/QGx_abc",
    "https://wns2-par02p.notify.windows.com/w/?token=abc",
  ])("받음: %s", (u) => expect(isKnownPushEndpoint(u)).toBe(true));
  it.each([
    "https://evil.example/x",
    "https://fcm.googleapis.com.evil.com/x",
    "https://evilfcm.googleapis.com/x",
    "https://push.apple.com.evil.com/x",
    "https://evilpush.apple.com/x",
    "https://.push.apple.com/x",
    "https://fcm.googleapis.com@evil.com/x",
    "https://user:pw@fcm.googleapis.com/x",
    "https://fcm.googleapis.com:8443/x",
    "https://FCM.googleapis.com/x",
    "https://fcm.googleapis.com",
    "http://fcm.googleapis.com/x",
    "https://127.0.0.1/x",
  ])("거절: %s", (u) => expect(isKnownPushEndpoint(u)).toBe(false));
});

describe("푸시 응답", () => {
  it("2xx 보냄, 404·410 만료(지움), 나머지 실패", () => {
    expect(pushOutcome(201)).toBe("sent");
    expect(pushOutcome(404)).toBe("expired");
    expect(pushOutcome(410)).toBe("expired");
    expect(pushOutcome(429)).toBe("failed");
    expect(pushOutcome(undefined)).toBe("failed");
  });
});

describe("VAPID 공개 키 바이트", () => {
  it("base64url(패딩 없음)을 바이트로", () => {
    expect([...vapidKeyBytes("AQID_-8")]).toEqual([1, 2, 3, 255, 239]);
  });
});
