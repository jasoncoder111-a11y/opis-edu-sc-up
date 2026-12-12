import { describe, expect, it } from "vitest";
import { COUNT_UP_MS, countUpValue, easeOutCubic } from "./countUp";

describe("easeOutCubic", () => {
  it("0과 1 사이로 고정되고 양 끝이 맞는다", () => {
    expect(easeOutCubic(-1)).toBe(0);
    expect(easeOutCubic(0)).toBe(0);
    expect(easeOutCubic(1)).toBe(1);
    expect(easeOutCubic(2)).toBe(1);
    expect(easeOutCubic(0.5)).toBeGreaterThan(0.5); // 앞쪽이 빠르다
  });
});

describe("countUpValue", () => {
  it("0에서 시작해 길이만큼 지나면 목표값에 닿는다", () => {
    expect(countUpValue(110, 0)).toBe(0);
    expect(countUpValue(110, COUNT_UP_MS)).toBe(110);
    expect(countUpValue(110, COUNT_UP_MS * 3)).toBe(110);
  });

  it("중간값은 정수이고, 줄어들지 않으며, 목표를 넘지 않는다", () => {
    let prev = 0;
    for (let t = 0; t <= COUNT_UP_MS; t += 16) {
      const v = countUpValue(110, t);
      expect(Number.isInteger(v)).toBe(true);
      expect(v).toBeGreaterThanOrEqual(prev);
      expect(v).toBeLessThanOrEqual(110);
      prev = v;
    }
  });

  it("목표가 0 이하이거나 길이가 0이면 바로 목표값", () => {
    expect(countUpValue(0, 10)).toBe(0);
    expect(countUpValue(-5, 10)).toBe(-5);
    expect(countUpValue(50, 10, 0)).toBe(50);
  });
});
