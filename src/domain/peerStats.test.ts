import { describe, expect, it } from "vitest";
import { PEER_STATS_MIN_SAMPLE, peerShareFor, peerShareText } from "./peerStats";

describe("동료 통계 (peerShareFor)", () => {
  it("최소 표본은 5명 (DB 함수와 같은 값)", () => {
    expect(PEER_STATS_MIN_SAMPLE).toBe(5);
  });
  it("행이 없으면(표본 부족·아직 안 답함) 보이지 않는다", () => {
    expect(peerShareFor([], "a")).toBeNull();
  });
  it("지금 고른 선택이 첫 선택과 같을 때만 비율을 보인다", () => {
    expect(peerShareFor([{ choiceId: "a", sharePct: 60 }], "a")).toBe(60);
    expect(peerShareFor([{ choiceId: "a", sharePct: 60 }], "b")).toBeNull();
  });
  it("0·100도 그대로", () => {
    expect(peerShareFor([{ choiceId: "a", sharePct: 0 }], "a")).toBe(0);
    expect(peerShareFor([{ choiceId: "a", sharePct: 100 }], "a")).toBe(100);
  });
  it("10% 단위가 아닌 값·범위 밖은 보이지 않는다", () => {
    for (const p of [62, -10, 110, Number.NaN, 4.5]) {
      expect(peerShareFor([{ choiceId: "a", sharePct: p }], "a")).toBeNull();
    }
  });
});

describe("동료 통계 문구 (peerShareText)", () => {
  it("대략 비율, 인원 수 없음", () => {
    expect(peerShareText(60)).toBe("동료 약 60%도 같은 선택을 했어요");
    expect(peerShareText(10)).toBe("동료 약 10%도 같은 선택을 했어요");
  });
  it("0과 100은 차분하게", () => {
    expect(peerShareText(0)).toBe("같은 선택을 한 동료는 아직 없어요");
    expect(peerShareText(100)).toBe("동료 모두 같은 선택을 했어요");
  });
});
