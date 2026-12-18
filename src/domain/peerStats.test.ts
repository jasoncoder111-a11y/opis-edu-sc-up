import { describe, expect, it } from "vitest";
import { PEER_STATS_MIN_SAMPLE, peerStatFor, peerStatText } from "./peerStats";

const rows = (...picks: number[]) => picks.map((p, i) => ({ choiceId: `c${i}`, picks: p }));

describe("동료 통계 (peerStatFor)", () => {
  it("최소 표본은 5명", () => {
    expect(PEER_STATS_MIN_SAMPLE).toBe(5);
  });
  it("응답한 동료가 5명 미만이면 보이지 않는다", () => {
    expect(peerStatFor(rows(2, 2), "c0")).toBeNull();
    expect(peerStatFor(rows(), "c0")).toBeNull();
    expect(peerStatFor(rows(4, 0, 0), "c0")).toBeNull();
  });
  it("5명부터 내 선택과 같은 동료 비율을 보인다", () => {
    expect(peerStatFor(rows(3, 2), "c0")).toEqual({ total: 5, pct: 60 });
    expect(peerStatFor(rows(3, 2), "c1")).toEqual({ total: 5, pct: 40 });
  });
  it("반올림한다", () => {
    expect(peerStatFor(rows(1, 1, 1, 1, 1, 1), "c0")).toEqual({ total: 6, pct: 17 });
    expect(peerStatFor(rows(2, 1), "c0")).toBeNull();
    expect(peerStatFor(rows(5, 3), "c0")).toEqual({ total: 8, pct: 63 });
  });
  it("고른 동료가 있으면 0%로, 다른 선택이 있으면 100%로 보이지 않는다", () => {
    expect(peerStatFor(rows(1, 299), "c0")).toEqual({ total: 300, pct: 1 });
    expect(peerStatFor(rows(299, 1), "c0")).toEqual({ total: 300, pct: 99 });
  });
  it("아무도 안 고른 선택은 0%, 모두 고른 선택은 100%", () => {
    expect(peerStatFor(rows(0, 5), "c0")).toEqual({ total: 5, pct: 0 });
    expect(peerStatFor(rows(5, 0), "c0")).toEqual({ total: 5, pct: 100 });
  });
  it("목록에 없는 선택지는 null, 이상한 수는 0으로 본다", () => {
    expect(peerStatFor(rows(3, 3), "zz")).toBeNull();
    expect(peerStatFor([...rows(5), { choiceId: "x", picks: -3 }, { choiceId: "y", picks: Number.NaN }], "c0")).toEqual({
      total: 5,
      pct: 100,
    });
  });
});

describe("동료 통계 문구 (peerStatText)", () => {
  it("비율과 응답 수", () => {
    expect(peerStatText({ total: 13, pct: 62 })).toBe("동료 62%도 같은 선택을 했어요 (동료 13명 응답)");
  });
  it("0%는 차분하게", () => {
    expect(peerStatText({ total: 5, pct: 0 })).toBe("같은 선택을 한 동료는 아직 없어요 (동료 5명 응답)");
  });
});
