import { describe, expect, it } from "vitest";
import { levelUp } from "@/domain/gamification/level";
import { LEVEL_UP_SEEN_KEY, takeUnseenLevel } from "./levelUpSeen";

function memory(init: Record<string, string> = {}) {
  const m = new Map(Object.entries(init));
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
}

describe("takeUnseenLevel", () => {
  it("레벨이 오르면 돌려주고 기록한다, 같은 레벨은 다시 돌려주지 않는다", () => {
    const s = memory();
    expect(takeUnseenLevel(levelUp(0, 110), s)?.name).toBe("견습 2");
    expect(s.m.get(LEVEL_UP_SEEN_KEY)).toBe("2");
    expect(takeUnseenLevel(levelUp(70, 90), s)).toBeNull();
    expect(takeUnseenLevel(levelUp(110, 220), s)?.name).toBe("견습 3");
  });

  it("두 단계 이상 오르면 가장 높은 레벨 하나만 알린다", () => {
    const s = memory();
    const up = takeUnseenLevel(levelUp(0, 450), s);
    expect(up?.name).toBe("숙련 1");
    expect(s.m.get(LEVEL_UP_SEEN_KEY)).toBe("4");
  });

  it("오르지 않았으면 아무것도 하지 않는다", () => {
    const s = memory();
    expect(takeUnseenLevel(levelUp(90, 120), s)).toBeNull();
    expect(s.m.has(LEVEL_UP_SEEN_KEY)).toBe(false);
  });

  it("저장값이 깨져 있거나 저장소가 없어도 알린다", () => {
    expect(takeUnseenLevel(levelUp(0, 90), memory({ [LEVEL_UP_SEEN_KEY]: "{깨짐" }))?.name).toBe("견습 2");
    expect(takeUnseenLevel(levelUp(0, 90), null)?.name).toBe("견습 2");
  });
});
