import { describe, expect, it } from "vitest";
import { vapidEnv } from "./env";

describe("VAPID 환경변수", () => {
  const full = { VAPID_PUBLIC_KEY: "pub", VAPID_PRIVATE_KEY: "priv", VAPID_SUBJECT: "mailto:ops@example.org" };
  it("셋 다 있으면 쓴다", () => {
    expect(vapidEnv(full)).toEqual({ publicKey: "pub", privateKey: "priv", subject: "mailto:ops@example.org" });
  });
  it("공개 키는 NEXT_PUBLIC_ 이름도 받는다", () => {
    expect(vapidEnv({ ...full, VAPID_PUBLIC_KEY: undefined, NEXT_PUBLIC_VAPID_PUBLIC_KEY: "pub2" })?.publicKey).toBe("pub2");
  });
  it("하나라도 없거나 연락처 형식이 틀리면 null (준비 중)", () => {
    expect(vapidEnv({})).toBeNull();
    expect(vapidEnv({ ...full, VAPID_PRIVATE_KEY: " " })).toBeNull();
    expect(vapidEnv({ ...full, VAPID_SUBJECT: "ops@example.org" })).toBeNull();
  });
});
