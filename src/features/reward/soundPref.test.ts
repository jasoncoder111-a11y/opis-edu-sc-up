import { describe, expect, it, vi } from "vitest";
import { readSoundEnabled, SOUND_KEY, subscribeSound, writeSoundEnabled } from "./soundPref";

function memoryStorage(initial: Record<string, string> = {}) {
  const m = new Map(Object.entries(initial));
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
}

describe("효과음 설정", () => {
  it("기본은 꺼짐", () => {
    expect(readSoundEnabled(memoryStorage())).toBe(false);
    expect(readSoundEnabled(null)).toBe(false);
    expect(readSoundEnabled(memoryStorage({ [SOUND_KEY]: "yes" }))).toBe(false);
  });

  it("켜고 끄면 저장되고 다시 읽힌다", () => {
    const s = memoryStorage();
    writeSoundEnabled(true, s);
    expect(s.m.get(SOUND_KEY)).toBe("on");
    expect(readSoundEnabled(s)).toBe(true);
    writeSoundEnabled(false, s);
    expect(readSoundEnabled(s)).toBe(false);
  });

  it("저장소 오류가 나도 꺼짐으로 동작한다", () => {
    const broken = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("denied");
      },
    };
    expect(readSoundEnabled(broken)).toBe(false);
    expect(() => writeSoundEnabled(true, broken)).not.toThrow();
  });

  it("바꾸면 구독자에게 알린다", () => {
    const listener = vi.fn();
    const unsubscribe = subscribeSound(listener);
    writeSoundEnabled(true, memoryStorage());
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
    writeSoundEnabled(false, memoryStorage());
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
