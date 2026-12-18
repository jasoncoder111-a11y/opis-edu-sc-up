import { describe, expect, it } from "vitest";
import {
  cacheHitTotals,
  callsPerDay,
  callTotals,
  fillRagDays,
  formatOrDash,
  formatSeoulTime,
  isEmptyUsage,
  limitBuckets,
  purposeName,
  recentDays,
  successRate,
  type AiCallDay,
} from "./aiUsage";

const call = (day: string, purpose: string, over: Partial<AiCallDay> = {}): AiCallDay => ({
  day,
  purpose,
  calls: 1,
  errors: 0,
  latencyMsSum: 0,
  latencyN: 0,
  tokensIn: 0,
  tokensOut: 0,
  ...over,
});

describe("recentDays", () => {
  it("오늘로 끝나는 7일, 오래된 날부터 (달·해 넘김 포함)", () => {
    expect(recentDays("2027-01-02")).toEqual([
      "2026-12-27", "2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02",
    ]);
  });
  it("날짜가 아니면 빈 목록", () => {
    expect(recentDays("x")).toEqual([]);
  });
});

describe("fillRagDays", () => {
  it("기록 없는 날은 0으로 채운다", () => {
    const days = fillRagDays("2026-12-18", [{ day: "2026-12-17", calls: 5, users: 1, atLimit: 0 }]);
    expect(days).toHaveLength(7);
    expect(days[5]).toEqual({ day: "2026-12-17", calls: 5, users: 1, atLimit: 0 });
    expect(days[6]).toEqual({ day: "2026-12-18", calls: 0, users: 0, atLimit: 0 });
  });
});

describe("limitBuckets", () => {
  it("1~5 · 6~10 · 11~19 · 20(한도) 구간으로 사람 수를 센다", () => {
    expect(limitBuckets([20, 20, 19, 11, 10, 6, 5, 1])).toEqual([
      { label: "1~5회", users: 2 },
      { label: "6~10회", users: 2 },
      { label: "11~19회", users: 2 },
      { label: "20회 (한도 다 씀)", users: 2 },
    ]);
  });
  it("아무도 안 썼으면 모두 0", () => {
    expect(limitBuckets([]).every((b) => b.users === 0)).toBe(true);
  });
});

describe("successRate", () => {
  it("오류를 뺀 비율(%)을 반올림", () => {
    expect(successRate(3, 1)).toBe(67);
    expect(successRate(10, 0)).toBe(100);
    expect(successRate(2, 5)).toBe(0);
  });
  it("호출이 없으면 null", () => {
    expect(successRate(0, 0)).toBeNull();
  });
});

describe("callTotals", () => {
  it("용도별 7일 합과 전체 합, 평균 지연은 지연이 적힌 행으로만", () => {
    const { byPurpose, all } = callTotals([
      call("2026-12-17", "rag", { calls: 2, errors: 1, latencyMsSum: 400, latencyN: 1, tokensIn: 10, tokensOut: 5 }),
      call("2026-12-18", "rag", { calls: 2, latencyMsSum: 200, latencyN: 2, tokensIn: 30, tokensOut: 15 }),
      call("2026-12-18", "generate", { calls: 1 }),
    ]);
    expect(byPurpose.map((p) => p.purpose)).toEqual(["rag", "generate"]);
    expect(byPurpose[0]).toEqual({ purpose: "rag", calls: 4, errors: 1, successRate: 75, avgLatencyMs: 200, tokensIn: 40, tokensOut: 20 });
    expect(byPurpose[1].avgLatencyMs).toBeNull();
    expect(all.calls).toBe(5);
    expect(all.successRate).toBe(80);
  });
  it("기록이 없으면 전체도 0, 성공률·지연은 없음", () => {
    const { byPurpose, all } = callTotals([]);
    expect(byPurpose).toEqual([]);
    expect(all).toMatchObject({ calls: 0, successRate: null, avgLatencyMs: null });
  });
});

describe("callsPerDay", () => {
  it("날짜별로 용도를 합치고 빈 날은 0", () => {
    const days = callsPerDay("2026-12-18", [call("2026-12-18", "rag", { calls: 2, errors: 1 }), call("2026-12-18", "generate")]);
    expect(days[6]).toEqual({ day: "2026-12-18", calls: 3, errors: 1 });
    expect(days[0]).toEqual({ day: "2026-12-12", calls: 0, errors: 0 });
  });
});

describe("표시", () => {
  it("용도 이름, 모르는 용도는 그대로", () => {
    expect(purposeName("rag")).toBe("AI 조사관 답변");
    expect(purposeName("")).toBe("용도 없음");
    expect(purposeName("other")).toBe("other");
  });
  it("값이 없으면 —, 있으면 천 단위 쉼표", () => {
    expect(formatOrDash(null, "ms")).toBe("—");
    expect(formatOrDash(1234, "ms")).toBe("1,234ms");
  });
  it("모든 값이 비었는지", () => {
    const empty = { today: "2026-12-18", ragDays: [], ragTodayCounts: [], cacheEntries: 0, cacheNew7d: 0, cacheDays: null, callDays: [], recentErrors: [] };
    expect(isEmptyUsage(empty)).toBe(true);
    expect(isEmptyUsage({ ...empty, cacheDays: [] })).toBe(true);
    expect(isEmptyUsage({ ...empty, cacheEntries: 1 })).toBe(false);
    expect(isEmptyUsage({ ...empty, cacheDays: [{ day: "2026-12-18", hits: 1, misses: 0 }] })).toBe(false);
  });
  it("캐시 적중률: 7일 합, 찾은 질문이 없으면 null", () => {
    expect(cacheHitTotals([{ day: "2026-12-17", hits: 1, misses: 2 }, { day: "2026-12-18", hits: 2, misses: 1 }])).toEqual({ hits: 3, misses: 3, hitRate: 50 });
    expect(cacheHitTotals([{ day: "2026-12-18", hits: 1, misses: 2 }]).hitRate).toBe(33);
    expect(cacheHitTotals([])).toEqual({ hits: 0, misses: 0, hitRate: null });
  });
});

describe("formatSeoulTime", () => {
  it("UTC 시각을 서울 시각으로 (날짜 넘김 포함)", () => {
    expect(formatSeoulTime("2026-12-18T16:30:00Z")).toBe("12.19 01:30");
    expect(formatSeoulTime("2026-12-18T01:05:00+00:00")).toBe("12.18 10:05");
  });
  it("읽지 못하면 그대로", () => {
    expect(formatSeoulTime("x")).toBe("x");
  });
});
