import { describe, expect, it } from "vitest";
import { XP_RULES, xpForCompletion } from "./xp";
import { daysBetween, emptyStreak, recordActivity } from "./streak";

describe("XP", () => {
  it("첫 완료는 완료 + 최선 선택 수만큼", () => {
    expect(xpForCompletion({ bestChoices: 3, firstTime: true })).toBe(
      XP_RULES.firstCompletion + 3 * XP_RULES.perBestChoice,
    );
  });
  it("다시 풀기는 작은 고정 보상 (반복 파밍 방지)", () => {
    expect(xpForCompletion({ bestChoices: 4, firstTime: false })).toBe(XP_RULES.replayCompletion);
  });
});

describe("연속일", () => {
  it("날짜 차이", () => expect(daysBetween("2026-12-31", "2027-01-01")).toBe(1));
  it("첫 학습은 1일", () => {
    expect(recordActivity(emptyStreak, "2026-12-12").streak.current).toBe(1);
  });
  it("같은 날은 그대로, 다음 날은 +1", () => {
    const d1 = recordActivity(emptyStreak, "2026-12-12").streak;
    expect(recordActivity(d1, "2026-12-12").streak).toEqual(d1);
    expect(recordActivity(d1, "2026-12-13").streak.current).toBe(2);
  });
  it("하루 비면 휴식권을 써서 이어감", () => {
    const s = { current: 5, best: 5, lastActive: "2026-12-10", restTokens: 1 };
    const r = recordActivity(s, "2026-12-12");
    expect(r.usedRestToken).toBe(true);
    expect(r.streak.current).toBe(6);
    expect(r.streak.restTokens).toBe(0);
  });
  it("휴식권이 없거나 오래 비면 벌칙 없이 1일부터", () => {
    const s = { current: 5, best: 9, lastActive: "2026-12-01", restTokens: 1 };
    const r = recordActivity(s, "2026-12-12");
    expect(r.streak.current).toBe(1);
    expect(r.streak.best).toBe(9);
    expect(r.streak.restTokens).toBe(1);
  });
  it("7일마다 휴식권 1개, 최대 2개", () => {
    const s = { current: 6, best: 6, lastActive: "2026-12-11", restTokens: 2 };
    expect(recordActivity(s, "2026-12-12").streak.restTokens).toBe(2);
    expect(recordActivity({ ...s, restTokens: 0 }, "2026-12-12").streak.restTokens).toBe(1);
  });
});
