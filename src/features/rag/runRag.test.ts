import { describe, expect, it } from "vitest";
import { fakeEmbedder, fakeTextGenerator } from "@/adapters/fake/llm";
import { err, ok, type Result } from "@/domain/result";
import type { ChunkSearcher, FoundChunk } from "@/ports/chunkSearch";
import type { Embedder } from "@/ports/llm";
import { runRag } from "./runRag";

const event = { eventId: "e1", eventFolder: "2025-09-19_월성2호기", eventLabel: "2025.09.19 · 월성2호기" };
const chunk: FoundChunk = { ...event, documentKind: "investigation", page: 7, content: "감속재 펌프를 정지한 후 수위 감소가 멈췄다." };

function searcher(result: Result<FoundChunk[]>) {
  const calls: Parameters<ChunkSearcher["search"]>[0][] = [];
  const s: ChunkSearcher = {
    async search(req) {
      calls.push(req);
      return result;
    },
  };
  return { s, calls };
}
const answer = fakeTextGenerator({ reply: "수위 감소가 멈췄습니다 [1]." });
const failingEmbedder: Embedder = { embed: async () => err("rate_limit", "x") };

describe("RAG 유스케이스", () => {
  it("질문을 임베딩해 사건과 함께 검색하고, 인용이 검증된 답을 돌려준다", async () => {
    const { s, calls } = searcher(ok([chunk]));
    const r = await runRag({ embedder: fakeEmbedder(), searcher: s, generator: answer }, { question: " 펌프 정지 후? ", eventId: "e1" });
    expect(r.ok && r.value).toMatchObject({ keywordOnly: false, attempts: 1, answer: { notFound: false } });
    expect(r.ok && r.value.answer.sentences[0].citations).toEqual([{ n: 1, ...event, documentKind: "investigation", page: 7 }]);
    expect(calls[0]).toMatchObject({ query: "펌프 정지 후?", eventId: "e1", limit: 8 });
    expect(calls[0].embedding).toHaveLength(8);
  });
  it.each([
    ["임베딩 장애", failingEmbedder],
    ["임베딩 미설정", null],
  ])("%s: 키워드만으로 진행한다", async (_name, embedder) => {
    const { s, calls } = searcher(ok([chunk]));
    const r = await runRag({ embedder, searcher: s, generator: answer }, { question: "펌프 정지 후?" });
    expect(r.ok && r.value.keywordOnly).toBe(true);
    expect(calls[0]).toMatchObject({ embedding: null, eventId: null });
  });
  it("검색 결과가 없으면 모델을 부르지 않고 확인되지 않음", async () => {
    const { s } = searcher(ok([]));
    const never = { generate: async () => { throw new Error("호출되면 안 된다"); } };
    const r = await runRag({ embedder: null, searcher: s, generator: never }, { question: "원인은?" });
    expect(r.ok && r.value).toMatchObject({ attempts: 0, answer: { notFound: true } });
  });
  it("검색 장애·모델 장애는 그대로 돌려준다", async () => {
    const down = searcher(err("unavailable", "x"));
    expect(await runRag({ embedder: null, searcher: down.s, generator: answer }, { question: "q" })).toMatchObject({ ok: false, code: "unavailable" });
    const { s } = searcher(ok([chunk]));
    const r = await runRag({ embedder: null, searcher: s, generator: fakeTextGenerator({ failWith: "timeout" }) }, { question: "q" });
    expect(r).toMatchObject({ ok: false, code: "timeout" });
  });
  it("답변 모델이 실패하면 같은 근거로 대체 모델에게 묻는다 (검색은 한 번)", async () => {
    const { s, calls } = searcher(ok([chunk]));
    const backup = { generate: async () => ok({ text: "수위 감소가 멈췄습니다 [1].", model: "backup" }) };
    for (const primary of [fakeTextGenerator({ failWith: "rate_limit" }), fakeTextGenerator({ reply: "근거 없는 문장입니다." })]) {
      const r = await runRag({ embedder: null, searcher: s, generator: primary, fallbackGenerator: backup }, { question: "q" });
      expect(r.ok && r.value.model).toBe("backup");
    }
    expect(calls).toHaveLength(2);
    const both = await runRag(
      { embedder: null, searcher: s, generator: fakeTextGenerator({ failWith: "timeout" }), fallbackGenerator: fakeTextGenerator({ failWith: "unavailable" }) },
      { question: "q" },
    );
    expect(both).toMatchObject({ ok: false, code: "unavailable" });
  });
  it("빈 질문은 아무것도 부르지 않는다", async () => {
    const { s, calls } = searcher(ok([chunk]));
    expect((await runRag({ embedder: fakeEmbedder(), searcher: s, generator: answer }, { question: "  " })).ok).toBe(false);
    expect(calls).toHaveLength(0);
  });
});
