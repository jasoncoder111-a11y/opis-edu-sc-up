import { describe, expect, it } from "vitest";
import { fakeEmbedder, fakeTextGenerator } from "@/adapters/fake/llm";
import { err, ok } from "@/domain/result";
import type { AuthReader } from "@/ports/auth";
import type { ChunkSearcher, FoundChunk } from "@/ports/chunkSearch";
import type { RagSentence } from "@/domain/rag";
import type { RagCache, RagCacheKey, RagQuota } from "@/ports/ragLimits";
import type { RagDeps } from "./runRag";
import { citedSources, handleRagRequest, parseRagBody, RAG_DAILY_LIMIT_MESSAGE } from "./ragRequest";

const EVENT = "3f1c2b9e-8a4d-4c1e-9b2a-1d2e3f4a5b6c";
const chunks: FoundChunk[] = [
  { documentKind: "investigation", page: 7, content: "감속재 펌프를 정지한 후 수위 감소가 멈췄다." },
  { documentKind: "grade", page: 2, content: "INES 0등급으로 평가했다." },
];
const loggedIn: AuthReader = { currentUser: async () => ({ id: "u1", email: null }) };
/** 가짜 한도: left회 남음 */
function quota(left = 20): RagQuota & { used: number } {
  const q = {
    used: 0,
    async use() {
      if (left <= 0) return ok({ allowed: false, remaining: 0 });
      q.used++;
      left--;
      return ok({ allowed: true, remaining: left });
    },
    async remaining() {
      return ok(left);
    },
  };
  return q;
}
/** 가짜 캐시: 메모리 */
function memoryCache(): RagCache & { saved: { key: string; userId: string }[] } {
  const store = new Map<string, RagSentence[]>();
  const c = {
    saved: [] as { key: string; userId: string }[],
    async get(k: RagCacheKey) {
      return store.get(`${k.question}|${k.eventId}`) ?? null;
    },
    async put(k: RagCacheKey, e: { userId: string; sentences: RagSentence[] }) {
      store.set(`${k.question}|${k.eventId}`, e.sentences);
      c.saved.push({ key: `${k.question}|${k.eventId}`, userId: e.userId });
    },
  };
  return c;
}
const loggedOut: AuthReader = { currentUser: async () => null };

function rag(over: Partial<RagDeps> = {}): { deps: RagDeps; calls: Parameters<ChunkSearcher["search"]>[0][] } {
  const calls: Parameters<ChunkSearcher["search"]>[0][] = [];
  const searcher: ChunkSearcher = {
    async search(req) {
      calls.push(req);
      return ok(chunks);
    },
  };
  return {
    deps: { embedder: fakeEmbedder(), searcher, generator: fakeTextGenerator({ reply: "수위 감소가 멈췄습니다 [1]. 등급은 0입니다 [2][1]." }), ...over },
    calls,
  };
}

describe("/api/rag 요청 처리", () => {
  it("로그인한 사용자의 질문에 인용된 답과 출처(문서·쪽)를 돌려준다", async () => {
    const { deps, calls } = rag();
    const r = await handleRagRequest({ auth: loggedIn, rag: deps, quota: quota(), cache: null }, { question: "펌프 정지 후?", eventId: EVENT });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ ok: true, notFound: false, keywordOnly: false, model: "fake-gen" });
    expect(r.body.ok && r.body.sources).toEqual([
      { documentKind: "investigation", page: 7, label: "조사보고서 7쪽" },
      { documentKind: "grade", page: 2, label: "등급평가 2쪽" },
    ]);
    expect(calls[0]).toMatchObject({ query: "펌프 정지 후?", eventId: EVENT });
  });

  it("로그인하지 않았거나 로컬 모드면 401", async () => {
    const { deps, calls } = rag();
    for (const auth of [loggedOut, null]) {
      const r = await handleRagRequest({ auth, rag: deps, quota: quota(), cache: null }, { question: "q" });
      expect(r).toMatchObject({ status: 401, body: { ok: false, error: "unauthorized" } });
    }
    expect(calls).toHaveLength(0);
  });

  it.each([
    ["본문 없음", null],
    ["배열", ["q"]],
    ["질문 없음", { eventId: EVENT }],
    ["빈 질문", { question: "   " }],
    ["질문이 글이 아님", { question: 3 }],
    ["eventId가 uuid가 아님", { question: "q", eventId: "2025-09-19_월성2호기" }],
  ])("입력이 잘못되면 400 (%s)", async (_name, body) => {
    const { deps, calls } = rag();
    const r = await handleRagRequest({ auth: loggedIn, rag: deps, quota: quota(), cache: null }, body);
    expect(r).toMatchObject({ status: 400, body: { ok: false, error: "bad_request" } });
    expect(calls).toHaveLength(0);
  });

  it("키·모델이 설정되지 않았으면 503 안내", async () => {
    const r = await handleRagRequest({ auth: loggedIn, rag: null, quota: quota(), cache: null }, { question: "q" });
    expect(r).toMatchObject({ status: 503, body: { ok: false, error: "not_configured" } });
  });

  it.each(["rate_limit", "timeout", "unavailable"] as const)("모델 장애(%s)는 503과 안내 문구, 스택 없음", async (code) => {
    const { deps } = rag({ generator: fakeTextGenerator({ failWith: code }) });
    const r = await handleRagRequest({ auth: loggedIn, rag: deps, quota: quota(), cache: null }, { question: "q" });
    expect(r.status).toBe(503);
    expect(r.body).toMatchObject({ ok: false, error: code });
    expect(!r.body.ok && r.body.message).toMatch(/잠시 후 다시/);
    expect(JSON.stringify(r.body)).not.toMatch(/fake failure/);
  });

  it("인용 검증을 두 번 통과하지 못하면 답을 버리고 안내한다", async () => {
    const { deps } = rag({ generator: fakeTextGenerator({ reply: "근거 없는 문장입니다." }) });
    const r = await handleRagRequest({ auth: loggedIn, rag: deps, quota: quota(), cache: null }, { question: "q" });
    expect(r).toMatchObject({ status: 503, body: { ok: false, error: "bad_output" } });
  });

  it("어댑터가 throw해도 503 안내로 바꾼다", async () => {
    const { deps } = rag({ searcher: { search: async () => { throw new Error("secret-key-in-stack"); } } });
    const r = await handleRagRequest({ auth: loggedIn, rag: deps, quota: quota(), cache: null }, { question: "q" });
    expect(r).toMatchObject({ status: 503, body: { ok: false, error: "unavailable" } });
    expect(JSON.stringify(r.body)).not.toMatch(/secret-key-in-stack/);
  });

  it("근거가 없으면 확인되지 않음 답과 빈 출처", async () => {
    const { deps } = rag({ searcher: { search: async () => ok([]) } });
    const r = await handleRagRequest({ auth: loggedIn, rag: deps, quota: quota(), cache: null }, { question: "q" });
    expect(r).toMatchObject({ status: 200, body: { ok: true, notFound: true, sources: [], model: null } });
  });
});

describe("/api/rag 일일 한도·캐시 (T4.4)", () => {
  it("답할 때마다 한 번 쓰고 남은 횟수를 알려 준다", async () => {
    const { deps } = rag();
    const q = quota(18);
    const r = await handleRagRequest({ auth: loggedIn, rag: deps, quota: q, cache: null }, { question: "q" });
    expect(r).toMatchObject({ status: 200, body: { ok: true, remaining: 17, cached: false } });
    expect(q.used).toBe(1);
  });

  it("오늘 한도를 다 쓰면 모델을 부르지 않고 429와 비난 없는 안내", async () => {
    const { deps, calls } = rag();
    const r = await handleRagRequest({ auth: loggedIn, rag: deps, quota: quota(0), cache: null }, { question: "q" });
    expect(r).toMatchObject({ status: 429, body: { ok: false, error: "daily_limit", remaining: 0, message: RAG_DAILY_LIMIT_MESSAGE } });
    expect(RAG_DAILY_LIMIT_MESSAGE).toMatch(/내일 다시/);
    expect(calls).toHaveLength(0);
  });

  it("한도를 확인하지 못하면 모델을 부르지 않고 503 안내", async () => {
    const { deps, calls } = rag();
    const broken: RagQuota = { use: async () => err("unavailable", "x"), remaining: async () => err("unavailable", "x") };
    const r = await handleRagRequest({ auth: loggedIn, rag: deps, quota: broken, cache: null }, { question: "q" });
    expect(r).toMatchObject({ status: 503, body: { ok: false, error: "unavailable" } });
    expect(calls).toHaveLength(0);
    const none = await handleRagRequest({ auth: loggedIn, rag: deps, quota: null, cache: null }, { question: "q" });
    expect(none).toMatchObject({ status: 503, body: { ok: false, error: "not_configured" } });
  });

  it("모델 장애로 실패해도 남은 횟수를 함께 알려 준다", async () => {
    const { deps } = rag({ generator: fakeTextGenerator({ failWith: "timeout" }) });
    const r = await handleRagRequest({ auth: loggedIn, rag: deps, quota: quota(5), cache: null }, { question: "q" });
    expect(r).toMatchObject({ status: 503, body: { ok: false, error: "timeout", remaining: 4 } });
  });

  it("같은 질문·같은 사건은 저장된 답을 한도 없이 다시 보여 준다", async () => {
    const { deps, calls } = rag();
    const cache = memoryCache();
    const q = quota(3);
    const first = await handleRagRequest({ auth: loggedIn, rag: deps, quota: q, cache }, { question: "펌프 정지 후?", eventId: EVENT });
    expect(first.body).toMatchObject({ ok: true, cached: false, remaining: 2 });
    expect(cache.saved).toEqual([{ key: `펌프 정지 후?|${EVENT}`, userId: "u1" }]);

    const again = await handleRagRequest({ auth: loggedIn, rag: deps, quota: q, cache }, { question: " 펌프  정지 후? ", eventId: EVENT });
    expect(again).toMatchObject({ status: 200, body: { ok: true, cached: true, remaining: 2, model: null } });
    expect(again.body.ok && again.body.sources).toEqual(first.body.ok && first.body.sources);
    expect(q.used).toBe(1);
    expect(calls).toHaveLength(1);

    // 다른 사건이면 새로 묻는다
    await handleRagRequest({ auth: loggedIn, rag: deps, quota: q, cache }, { question: "펌프 정지 후?" });
    expect(calls).toHaveLength(2);
  });

  it("한도를 다 써도 저장된 답은 보여 준다", async () => {
    const { deps } = rag();
    const cache = memoryCache();
    await handleRagRequest({ auth: loggedIn, rag: deps, quota: quota(1), cache }, { question: "q" });
    const r = await handleRagRequest({ auth: loggedIn, rag: deps, quota: quota(0), cache }, { question: "q" });
    expect(r).toMatchObject({ status: 200, body: { ok: true, cached: true, remaining: 0 } });
  });

  it("근거를 못 찾은 답·키워드만으로 찾은 답은 저장하지 않는다", async () => {
    const cache = memoryCache();
    const empty = rag({ searcher: { search: async () => ok([]) } });
    await handleRagRequest({ auth: loggedIn, rag: empty.deps, quota: quota(), cache }, { question: "q" });
    const keywordOnly = rag({ embedder: null });
    const r = await handleRagRequest({ auth: loggedIn, rag: keywordOnly.deps, quota: quota(), cache }, { question: "q" });
    expect(r.body).toMatchObject({ ok: true, keywordOnly: true });
    expect(cache.saved).toHaveLength(0);
  });
});

describe("parseRagBody·citedSources", () => {
  it("질문을 다듬고, 빈 eventId는 없음으로 본다", () => {
    expect(parseRagBody({ question: "  펌프\n 정지? ", eventId: "" })).toEqual({ question: "펌프 정지?", eventId: null });
  });
  it("같은 문서·쪽은 한 번만", () => {
    const c = { n: 1, documentKind: "investigation" as const, page: 7 };
    expect(citedSources([{ text: "a", citations: [c] }, { text: "b", citations: [{ ...c, n: 2 }] }])).toHaveLength(1);
  });
});
