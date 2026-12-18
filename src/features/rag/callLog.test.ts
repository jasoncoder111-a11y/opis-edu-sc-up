/** 호출 기록 (T6.5): 모델 호출마다 한 줄, 캐시는 적중·빗나감 수만. 질문·답변·사용자는 기록에 들어가지 않는다 */
import { describe, expect, it } from "vitest";
import { fakeEmbedder } from "@/adapters/fake/llm";
import { emptyUsageLog, toCallLogRows } from "@/domain/aiCallLog";
import { err, ok } from "@/domain/result";
import type { AuthReader } from "@/ports/auth";
import type { ChunkSearcher, FoundChunk } from "@/ports/chunkSearch";
import type { RagSentence } from "@/domain/rag";
import type { RagCache, RagQuota } from "@/ports/ragLimits";
import type { TextGenerator } from "@/ports/llm";
import { timedCall } from "./callLog";
import { handleRagRequest } from "./ragRequest";
import type { RagDeps } from "./runRag";

const QUESTION = "감속재 펌프를 정지한 뒤 수위는 어떻게 됐나요?";
const ANSWER = "수위 감소가 멈췄습니다 [1].";
const chunk: FoundChunk = {
  eventId: "e1",
  eventFolder: "2025-09-19_월성2호기",
  eventLabel: "2025.09.19 · 월성2호기",
  documentKind: "investigation",
  page: 7,
  content: "감속재 펌프를 정지한 후 수위 감소가 멈췄다.",
};
const user: AuthReader = { currentUser: async () => ({ id: "user-123", email: "learner@gmail.com" }) };
const quota: RagQuota = { use: async () => ok({ allowed: true, remaining: 19 }), remaining: async () => ok(19) };
const searcher: ChunkSearcher = { search: async () => ok([chunk]) };

function scripted(replies: (string | null)[]): TextGenerator {
  let i = 0;
  return {
    async generate() {
      const reply = replies[i++];
      return reply === null ? err("rate_limit", "429") : ok({ text: reply ?? "", model: "m", usage: { tokensIn: 100, tokensOut: 20 } });
    },
  };
}
function memoryCache(): RagCache {
  const store = new Map<string, RagSentence[]>();
  return {
    get: async (k) => store.get(`${k.question}|${k.eventId}`) ?? null,
    put: async (k, e) => void store.set(`${k.question}|${k.eventId}`, e.sentences),
  };
}
const deps = (over: Partial<RagDeps> = {}): RagDeps => ({ embedder: fakeEmbedder(), searcher, generator: scripted([ANSWER]), ...over });

describe("timedCall", () => {
  it("지연·토큰을 재고 기록에 한 줄 더한다", async () => {
    const log = emptyUsageLog();
    const times = [1000, 1250.4];
    const { result, entry } = await timedCall(log, "rag", async () => ok({ usage: { tokensIn: 5, tokensOut: 1 } }), () => times.shift() ?? 0);
    expect(result.ok).toBe(true);
    expect(log.calls).toEqual([{ purpose: "rag", status: "ok", latencyMs: 250, tokensIn: 5, tokensOut: 1, error: null }]);
    expect(entry).toBe(log.calls[0]);
  });
  it("실패는 오류 코드만 (메시지는 남기지 않는다)", async () => {
    const log = emptyUsageLog();
    await timedCall(log, "embedding", async () => err("unavailable", "서버 오류(502) 본문"));
    expect(log.calls[0]).toMatchObject({ purpose: "embedding", status: "error", error: "unavailable", tokensIn: null });
    expect(JSON.stringify(log)).not.toContain("본문");
  });
  it("기록이 없으면 그냥 부른다", async () => {
    const { result, entry } = await timedCall(undefined, "rag", async () => ok({}));
    expect(result.ok).toBe(true);
    expect(entry).toBeNull();
  });
});

describe("/api/rag 사용 기록", () => {
  it("임베딩 1 + 답변 1 호출을 적고, 캐시 빗나감 1을 센다", async () => {
    const log = emptyUsageLog();
    const r = await handleRagRequest({ auth: user, rag: deps(), quota, cache: memoryCache(), log }, { question: QUESTION });
    expect(r.status).toBe(200);
    expect(log.calls.map((c) => [c.purpose, c.status, c.error])).toEqual([
      ["embedding", "ok", null],
      ["rag", "ok", null],
    ]);
    expect(log.calls[1]).toMatchObject({ tokensIn: 100, tokensOut: 20 });
    expect(log).toMatchObject({ cacheHits: 0, cacheMisses: 1 });
  });

  it("저장된 답으로 답하면 모델 호출 없이 적중 1만 센다", async () => {
    const cache = memoryCache();
    await handleRagRequest({ auth: user, rag: deps(), quota, cache, log: emptyUsageLog() }, { question: QUESTION });
    const log = emptyUsageLog();
    const r = await handleRagRequest({ auth: user, rag: deps(), quota, cache, log }, { question: QUESTION });
    expect(r.body).toMatchObject({ ok: true, cached: true });
    expect(log).toEqual({ calls: [], cacheHits: 1, cacheMisses: 0 });
  });

  it("캐시가 없으면(서버 키 없음) 적중·빗나감을 세지 않는다", async () => {
    const log = emptyUsageLog();
    await handleRagRequest({ auth: user, rag: deps(), quota, cache: null, log }, { question: QUESTION });
    expect(log).toMatchObject({ cacheHits: 0, cacheMisses: 0 });
    expect(log.calls).toHaveLength(2);
  });

  it("인용 검증 실패는 bad_citation, 장애는 그 코드, 대체 모델 호출도 각각 한 줄", async () => {
    const log = emptyUsageLog();
    const r = await handleRagRequest(
      {
        auth: user,
        rag: deps({ embedder: null, generator: scripted(["인용 없는 답입니다.", null]), fallbackGenerator: scripted([ANSWER]) }),
        quota,
        cache: null,
        log,
      },
      { question: QUESTION },
    );
    expect(r.status).toBe(200);
    expect(log.calls.map((c) => [c.purpose, c.status, c.error])).toEqual([
      ["rag", "error", "bad_citation"],
      ["rag", "error", "rate_limit"],
      ["rag", "ok", null],
    ]);
  });

  it("임베딩 장애도 기록하고 키워드 검색으로 답한다", async () => {
    const log = emptyUsageLog();
    const r = await handleRagRequest(
      { auth: user, rag: deps({ embedder: { embed: async () => err("timeout", "x") } }), quota, cache: null, log },
      { question: QUESTION },
    );
    expect(r.body).toMatchObject({ ok: true, keywordOnly: true });
    expect(log.calls[0]).toMatchObject({ purpose: "embedding", status: "error", error: "timeout" });
  });

  it("저장할 행에 질문·답변·사용자 id·이메일이 없다", async () => {
    const log = emptyUsageLog();
    await handleRagRequest({ auth: user, rag: deps(), quota, cache: memoryCache(), log }, { question: QUESTION });
    const saved = JSON.stringify({ rows: toCallLogRows(log), hits: log.cacheHits, misses: log.cacheMisses });
    for (const pii of ["감속재", "수위", "user-123", "learner@gmail.com", "2025-09-19"]) expect(saved).not.toContain(pii);
  });

  it("로그인 전·한도 초과는 모델을 부르지 않아 호출 기록이 없다", async () => {
    const log = emptyUsageLog();
    await handleRagRequest({ auth: { currentUser: async () => null }, rag: deps(), quota, cache: null, log }, { question: QUESTION });
    const full: RagQuota = { use: async () => ok({ allowed: false, remaining: 0 }), remaining: async () => ok(0) };
    await handleRagRequest({ auth: user, rag: deps(), quota: full, cache: null, log }, { question: QUESTION });
    expect(log.calls).toEqual([]);
  });
});
