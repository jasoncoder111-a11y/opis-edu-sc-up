import { describe, expect, it } from "vitest";
import { emptyUsageLog, hasUsage, MAX_CALLS_PER_REQUEST, toCallLogRows, tokenCount, usageFrom, type AiCallEntry } from "./aiCallLog";

const ok: AiCallEntry = { purpose: "rag", status: "ok", latencyMs: 812.6, tokensIn: 300, tokensOut: 40, error: null };

describe("AI 호출 기록 → 저장할 행", () => {
  it("정해진 열만 담는다 (질문·답변·사용자·키 칸이 없다)", () => {
    const log = emptyUsageLog();
    // 다른 값이 섞여 들어와도 허용 목록 밖의 칸은 저장하지 않는다
    log.calls.push({ ...ok, question: "펌프는 왜 멈췄나요?", userId: "u1", email: "a@b.c", apiKey: "sk-secret" } as AiCallEntry);
    const rows = toCallLogRows(log);
    expect(rows).toEqual([{ purpose: "rag", status: "ok", latency_ms: 813, tokens_in: 300, tokens_out: 40, error: null }]);
    expect(Object.keys(rows[0]).sort()).toEqual(["error", "latency_ms", "purpose", "status", "tokens_in", "tokens_out"]);
    const text = JSON.stringify(rows);
    for (const secret of ["펌프", "u1", "a@b.c", "sk-secret"]) expect(text).not.toContain(secret);
  });
  it("오류 행은 정해진 코드만, 성공 행은 오류 없음", () => {
    const log = emptyUsageLog();
    log.calls.push(
      { purpose: "embedding", status: "error", latencyMs: 30, tokensIn: null, tokensOut: null, error: "rate_limit" },
      { ...ok, status: "error", error: "bad_citation" },
      { ...ok, status: "error", error: "키 sk-secret 응답 본문" as AiCallEntry["error"] }, // 목록 밖 → 버림
      { ...ok, status: "error", error: null }, // 코드 없는 오류 → 버림
      { ...ok, purpose: "generate" as AiCallEntry["purpose"] }, // 모르는 용도 → 버림
      { ...ok, error: "timeout" }, // 성공에 붙은 오류는 지운다
    );
    expect(toCallLogRows(log).map((r) => [r.purpose, r.status, r.error])).toEqual([
      ["embedding", "error", "rate_limit"],
      ["rag", "error", "bad_citation"],
      ["rag", "ok", null],
    ]);
  });
  it("지연은 0~10분 정수, 토큰은 0 이상 정수만, 최대 10행", () => {
    const log = emptyUsageLog();
    log.calls.push({ ...ok, latencyMs: -3, tokensIn: 1.5, tokensOut: -2 }, { ...ok, latencyMs: Number.NaN }, { ...ok, latencyMs: 9e9 });
    expect(toCallLogRows(log).map((r) => [r.latency_ms, r.tokens_in, r.tokens_out])).toEqual([
      [0, null, null],
      [0, 300, 40],
      [600_000, 300, 40],
    ]);
    const many = emptyUsageLog();
    for (let i = 0; i < 15; i++) many.calls.push(ok);
    expect(toCallLogRows(many)).toHaveLength(MAX_CALLS_PER_REQUEST);
  });
  it("기록할 것이 있는지", () => {
    expect(hasUsage(emptyUsageLog())).toBe(false);
    expect(hasUsage({ ...emptyUsageLog(), cacheMisses: 1 })).toBe(true);
    expect(hasUsage({ ...emptyUsageLog(), calls: [ok] })).toBe(true);
  });
});

describe("응답의 토큰 수", () => {
  it("usage.prompt_tokens·completion_tokens만 읽는다", () => {
    expect(usageFrom({ usage: { prompt_tokens: 10, completion_tokens: 2 }, choices: [{ message: { content: "답" } }] })).toEqual({ tokensIn: 10, tokensOut: 2 });
    expect(usageFrom({})).toEqual({ tokensIn: null, tokensOut: null });
    expect(usageFrom(null)).toEqual({ tokensIn: null, tokensOut: null });
    expect(usageFrom({ usage: "x" })).toEqual({ tokensIn: null, tokensOut: null });
  });
  it("tokenCount: 0 이상 정수", () => {
    expect(tokenCount(0)).toBe(0);
    expect(tokenCount(-1)).toBeNull();
    expect(tokenCount("5")).toBeNull();
    expect(tokenCount(2.5)).toBeNull();
  });
});
