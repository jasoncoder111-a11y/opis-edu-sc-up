import { describe, expect, it } from "vitest";
import { newlyEarnedIds } from "./collectionSeen";

const col = {
  a: { acquiredAt: "2026-12-01T00:00:00.000Z" },
  b: { acquiredAt: "2026-12-10T09:00:00.000Z" },
  c: { acquiredAt: "2026-12-10T09:00:00+00:00" },
};

describe("newlyEarnedIds", () => {
  it("마지막으로 본 뒤 얻은 카드만 고른다 (시각 표기가 달라도)", () => {
    expect([...newlyEarnedIds(col, "2026-12-05T00:00:00.000Z")].sort()).toEqual(["b", "c"]);
    expect(newlyEarnedIds(col, "2026-12-11T00:00:00.000Z").size).toBe(0);
  });

  it("본 적이 없으면 가진 카드 모두가 새 카드", () => {
    expect(newlyEarnedIds(col, null).size).toBe(3);
    expect(newlyEarnedIds({}, null).size).toBe(0);
  });

  it("같은 시각에 얻은 카드는 이미 본 것으로 본다", () => {
    expect(newlyEarnedIds(col, "2026-12-10T09:00:00.000Z").size).toBe(0);
  });
});
