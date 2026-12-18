import { describe, expect, it } from "vitest";
import { readOnline, subscribeOnline } from "./onlineStatus";
import { sessionMarkerValue, swMode } from "./swMode";

describe("서비스 워커 등록 여부", () => {
  it("운영 빌드에서만 등록한다", () => {
    expect(swMode({ nodeEnv: "production", disabled: undefined })).toBe("register");
    expect(swMode({ nodeEnv: "development", disabled: undefined })).toBe("off");
    expect(swMode({ nodeEnv: "test", disabled: "" })).toBe("off");
    expect(swMode({ nodeEnv: undefined, disabled: undefined })).toBe("off");
  });

  it("끄기 스위치는 어느 빌드에서나 해제한다", () => {
    expect(swMode({ nodeEnv: "production", disabled: "1" })).toBe("unregister");
    expect(swMode({ nodeEnv: "production", disabled: " TRUE " })).toBe("unregister");
    expect(swMode({ nodeEnv: "development", disabled: "true" })).toBe("unregister");
    expect(swMode({ nodeEnv: "production", disabled: "0" })).toBe("register");
  });
});

describe("온라인 상태", () => {
  it("알 수 없으면 온라인으로 본다", () => {
    expect(readOnline(null)).toBe(true);
    expect(readOnline({})).toBe(true);
    expect(readOnline({ onLine: true })).toBe(true);
    expect(readOnline({ onLine: false })).toBe(false);
  });

  it("online·offline 이벤트를 구독하고 해제한다", () => {
    const on = new Map<string, () => void>();
    const target = {
      addEventListener: (t: string, l: () => void) => void on.set(t, l),
      removeEventListener: (t: string) => void on.delete(t),
    } as unknown as Window;
    let calls = 0;
    const off = subscribeOnline(() => calls++, target);
    on.get("offline")?.();
    on.get("online")?.();
    expect(calls).toBe(2);
    off();
    expect(on.size).toBe(0);
  });
});

describe("세션 표시 값", () => {
  it("로컬 모드·로그인·비로그인", () => {
    expect(sessionMarkerValue(false, false)).toBe("local");
    expect(sessionMarkerValue(true, true)).toBe("1");
    expect(sessionMarkerValue(true, false)).toBe("0");
  });
});
