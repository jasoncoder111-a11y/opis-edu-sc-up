import { describe, expect, it, vi } from "vitest";
import { MASCOT_KEY, readMascotEnabled, subscribeMascot, writeMascotEnabled } from "./mascotPref";

function memoryStorage(initial: Record<string, string> = {}) {
  const m = new Map(Object.entries(initial));
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
}

describe("캐릭터 보이기 설정", () => {
  it("기본은 켜짐 (명시적으로 끈 경우에만 꺼짐)", () => {
    expect(readMascotEnabled(memoryStorage())).toBe(true);
    expect(readMascotEnabled(null)).toBe(true);
    expect(readMascotEnabled(memoryStorage({ [MASCOT_KEY]: "weird" }))).toBe(true);
    expect(readMascotEnabled(memoryStorage({ [MASCOT_KEY]: "off" }))).toBe(false);
  });

  it("끄고 켜면 저장되고 다시 읽힌다", () => {
    const s = memoryStorage();
    writeMascotEnabled(false, s);
    expect(s.m.get(MASCOT_KEY)).toBe("off");
    expect(readMascotEnabled(s)).toBe(false);
    writeMascotEnabled(true, s);
    expect(readMascotEnabled(s)).toBe(true);
  });

  it("저장소 오류가 나도 켜짐으로 동작한다", () => {
    const broken = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("denied");
      },
    };
    expect(readMascotEnabled(broken)).toBe(true);
    expect(() => writeMascotEnabled(false, broken)).not.toThrow();
  });

  it("바꾸면 구독자에게 알린다", () => {
    const listener = vi.fn();
    const unsubscribe = subscribeMascot(listener);
    writeMascotEnabled(false, memoryStorage());
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
    writeMascotEnabled(true, memoryStorage());
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
