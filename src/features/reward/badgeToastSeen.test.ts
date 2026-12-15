import { describe, expect, it } from "vitest";
import { BADGES, BADGE_TIERS, type EarnedTier } from "@/domain/gamification/badges";
import { BADGE_TOAST_SEEN_KEY, takeUnseenTiers } from "./badgeToastSeen";

function memory(init: Record<string, string> = {}) {
  const m = new Map(Object.entries(init));
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
}

const [bronze, silver] = BADGE_TIERS;
const e = (i: number, tier = bronze): EarnedTier => ({ badge: BADGES[i], tier });

describe("takeUnseenTiers", () => {
  it("처음 얻은 등급은 돌려주고 기록한다, 같은 등급은 다시 돌려주지 않는다", () => {
    const s = memory();
    expect(takeUnseenTiers([e(0), e(3)], s)).toHaveLength(2);
    expect(JSON.parse(s.m.get(BADGE_TOAST_SEEN_KEY)!)).toEqual(["procedure:bronze", "verification:bronze"]);
    expect(takeUnseenTiers([e(0)], s)).toEqual([]);
    expect(takeUnseenTiers([e(0, silver)], s)).toEqual([e(0, silver)]);
  });

  it("저장값이 깨져 있거나 저장소가 없어도 알린다", () => {
    expect(takeUnseenTiers([e(1)], memory({ [BADGE_TOAST_SEEN_KEY]: "{깨짐" }))).toHaveLength(1);
    expect(takeUnseenTiers([e(1)], null)).toHaveLength(1);
    expect(takeUnseenTiers([], memory())).toEqual([]);
  });
});
