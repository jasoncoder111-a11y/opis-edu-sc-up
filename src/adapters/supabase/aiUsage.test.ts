import { describe, expect, it } from "vitest";
import { toAiUsage } from "./aiUsage";

const db = {
  today: "2026-12-18",
  rag_days: [{ day: "2026-12-18", calls: 23, users: 2, at_limit: 1 }],
  rag_today_counts: [20, 3],
  cache_entries: 2,
  cache_new_7d: 1,
  call_days: [{ day: "2026-12-18", purpose: "rag", calls: 3, errors: 1, latency_ms_sum: 400, latency_n: 2, tokens_in: 30, tokens_out: 20 }],
  recent_errors: [{ at: "2026-12-18T01:00:00+00:00", purpose: "rag", status: null, error: "rate_limit 429" }],
};

describe("toAiUsage (admin_ai_usage 결과)", () => {
  it("DB 모양을 화면 값으로", () => {
    expect(toAiUsage(db)).toEqual({
      today: "2026-12-18",
      ragDays: [{ day: "2026-12-18", calls: 23, users: 2, atLimit: 1 }],
      ragTodayCounts: [20, 3],
      cacheEntries: 2,
      cacheNew7d: 1,
      cacheDays: null,
      callDays: [{ day: "2026-12-18", purpose: "rag", calls: 3, errors: 1, latencyMsSum: 400, latencyN: 2, tokensIn: 30, tokensOut: 20 }],
      recentErrors: [{ at: "2026-12-18T01:00:00+00:00", purpose: "rag", status: null, error: "rate_limit 429" }],
    });
  });
  it("cache_days(034)가 있으면 날짜별 적중, 없으면 null", () => {
    expect(toAiUsage({ ...db, cache_days: [{ day: "2026-12-18", hits: 3, misses: 1 }] })?.cacheDays).toEqual([
      { day: "2026-12-18", hits: 3, misses: 1 },
    ]);
    expect(toAiUsage({ ...db, cache_days: [] })?.cacheDays).toEqual([]);
    expect(toAiUsage(db)?.cacheDays).toBeNull();
    expect(toAiUsage({ ...db, cache_days: [{ day: "2026-12-18", hits: -1, misses: 0 }] })).toBeNull();
    expect(toAiUsage({ ...db, cache_days: {} })).toBeNull();
  });
  it("빈 표는 빈 목록·0", () => {
    const u = toAiUsage({ ...db, rag_days: [], rag_today_counts: [], cache_entries: 0, cache_new_7d: 0, call_days: [], recent_errors: [] });
    expect(u?.ragDays).toEqual([]);
    expect(u?.cacheEntries).toBe(0);
  });
  it("모양이 다르면 null (숫자 아님·음수·날짜 아님·목록 아님)", () => {
    expect(toAiUsage(null)).toBeNull();
    expect(toAiUsage({ ...db, today: "어제" })).toBeNull();
    expect(toAiUsage({ ...db, cache_entries: -1 })).toBeNull();
    expect(toAiUsage({ ...db, rag_today_counts: ["x"] })).toBeNull();
    expect(toAiUsage({ ...db, call_days: {} })).toBeNull();
    expect(toAiUsage({ ...db, rag_days: [{ day: "2026-12-18", calls: "많음", users: 1, at_limit: 0 }] })).toBeNull();
    expect(toAiUsage({ ...db, recent_errors: [{ at: "x" }] })).toBeNull();
  });
});
