/** OpenAI 호환 어댑터: 가짜와 같은 계약 묶음 + 응답 분류 (네트워크 없음, fetch 주입). */
import { describe, expect, it } from "vitest";
import { embedderContract, textGeneratorContract } from "@/adapters/fake/llm.contract.test";
import { EMBED_DIM, fitVector, openAICompatibleEmbedder } from "@/adapters/embedder/openaiCompatible";
import { openAICompatibleGenerator } from "./openaiCompatible";

const KEY = "sk-test-secret";

function respond(status: number, body: unknown, seen?: { url?: string; init?: RequestInit }): typeof fetch {
  return (async (url: RequestInfo | URL, init?: RequestInit) => {
    if (seen) Object.assign(seen, { url: String(url), init });
    return new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
  }) as typeof fetch;
}
const chat = (content: unknown, model = "served/model") => ({ model, choices: [{ message: { content } }] });
const gen = (f: typeof fetch) => openAICompatibleGenerator({ model: "m", apiKey: KEY, fetch: f });
const vec = (n: number, at = 0) => Array.from({ length: n }, (_, i) => (i === at ? 3 : 0));

textGeneratorContract("openai-compatible", () => gen(respond(200, chat("안녕하세요"))), () => gen(respond(429, {})));
embedderContract("openai-compatible", () =>
  openAICompatibleEmbedder({
    model: "e",
    apiKey: KEY,
    fetch: respond(200, { data: [{ index: 1, embedding: vec(2048, 1) }, { index: 0, embedding: vec(2048, 0) }] }),
  }),
);

describe("생성 어댑터", () => {
  it("요청 모양: 주소·키·메시지, 스키마가 있으면 JSON 모드", async () => {
    const seen: { url?: string; init?: RequestInit } = {};
    const g = openAICompatibleGenerator({ model: "m", apiKey: KEY, baseUrl: "https://llm.internal/v1/", fetch: respond(200, chat("ok"), seen) });
    const r = await g.generate({ system: "s", prompt: "p", jsonSchema: {} });
    expect(r).toEqual({ ok: true, value: { text: "ok", model: "served/model", usage: { tokensIn: null, tokensOut: null } } });
    expect(seen.url).toBe("https://llm.internal/v1/chat/completions");
    expect(new Headers(seen.init?.headers).get("authorization")).toBe(`Bearer ${KEY}`);
    const body = JSON.parse(String(seen.init?.body));
    expect(body).toMatchObject({ model: "m", response_format: { type: "json_object" } });
    expect(body.messages).toEqual([{ role: "system", content: "s" }, { role: "user", content: "p" }]);
  });
  it.each([
    [429, {}, "rate_limit"],
    [503, {}, "unavailable"],
    [401, { error: { message: `bad key ${KEY}` } }, "unavailable"],
    [200, "<html>", "bad_output"],
    [200, { choices: [] }, "bad_output"],
    [200, chat("  "), "bad_output"],
    [200, chat(null), "bad_output"],
    [200, { error: { code: 429 } }, "rate_limit"],
    [200, { error: { code: 502, message: KEY } }, "unavailable"],
  ])("응답 %i %j → %s", async (status, body, code) => {
    const r = await gen(respond(status, body)).generate({ system: "s", prompt: "p" });
    expect(r).toMatchObject({ ok: false, code });
    expect(JSON.stringify(r)).not.toContain(KEY); // 키·응답 본문을 오류에 남기지 않는다
  });
  it("토큰 수(usage)만 꺼낸다: 정수가 아니면 null (호출 기록용)", async () => {
    const r = await gen(respond(200, { ...chat("ok"), usage: { prompt_tokens: 321, completion_tokens: 45, total_tokens: 366 } })).generate({ system: "s", prompt: "p" });
    expect(r.ok && r.value.usage).toEqual({ tokensIn: 321, tokensOut: 45 });
    const odd = await gen(respond(200, { ...chat("ok"), usage: { prompt_tokens: "많음", completion_tokens: -1 } })).generate({ system: "s", prompt: "p" });
    expect(odd.ok && odd.value.usage).toEqual({ tokensIn: null, tokensOut: null });
  });
  it("시간 초과와 연결 실패를 구분한다", async () => {
    const hang = ((_u: RequestInfo | URL, init?: RequestInit) =>
      new Promise((_res, rej) => init?.signal?.addEventListener("abort", () => rej(init.signal?.reason)))) as typeof fetch;
    const slow = openAICompatibleGenerator({ model: "m", apiKey: KEY, timeoutMs: 5, fetch: hang });
    expect(await slow.generate({ system: "s", prompt: "p" })).toMatchObject({ ok: false, code: "timeout" });
    const down = gen((async () => { throw new TypeError(`fetch failed ${KEY}`); }) as typeof fetch);
    const r = await down.generate({ system: "s", prompt: "p" });
    expect(r).toMatchObject({ ok: false, code: "unavailable" });
    expect(JSON.stringify(r)).not.toContain(KEY);
  });
});

describe("임베딩 어댑터", () => {
  const emb = (f: typeof fetch) => openAICompatibleEmbedder({ model: "e", apiKey: KEY, fetch: f });
  it("1024차원으로 자르고 정규화하며 index 순서로 돌려준다", async () => {
    const r = await emb(respond(200, { data: [{ index: 1, embedding: vec(2048, 1) }, { index: 0, embedding: vec(2048, 0) }] })).embed(["가", "나"]);
    expect(r.ok && r.value.dim).toBe(EMBED_DIM);
    expect(r.ok && r.value.vectors[0][0]).toBe(1);
    expect(r.ok && r.value.vectors[1][1]).toBe(1);
  });
  it("입력 토큰 수가 있으면 담는다 (출력 토큰은 없음)", async () => {
    const r = await emb(respond(200, { data: [{ index: 0, embedding: vec(2048) }], usage: { prompt_tokens: 9, total_tokens: 9 } })).embed(["가"]);
    expect(r.ok && r.value.usage).toEqual({ tokensIn: 9, tokensOut: null });
  });
  it("입력이 없으면 호출하지 않는다", async () => {
    const never = (async () => { throw new Error("호출되면 안 된다"); }) as typeof fetch;
    expect(await emb(never).embed([])).toMatchObject({ ok: true, value: { vectors: [] } });
  });
  it.each([
    ["개수 부족", { data: [{ index: 0, embedding: vec(2048) }] }],
    ["차원 부족", { data: [{ index: 0, embedding: vec(512) }, { index: 1, embedding: vec(512) }] }],
    ["길이 0", { data: [{ index: 0, embedding: vec(2048, -1) }, { index: 1, embedding: vec(2048) }] }],
    ["index 중복", { data: [{ index: 0, embedding: vec(2048) }, { index: 0, embedding: vec(2048) }] }],
    ["data 없음", { object: "list" }],
  ])("%s → bad_output", async (_name, body) => {
    expect(await emb(respond(200, body)).embed(["가", "나"])).toMatchObject({ ok: false, code: "bad_output" });
  });
  it("장애는 그대로 돌려준다", async () => {
    expect(await emb(respond(429, {})).embed(["가"])).toMatchObject({ ok: false, code: "rate_limit" });
  });
  it("fitVector: 숫자가 아닌 값은 거부", () => {
    expect(fitVector([1, Number.NaN], 2)).toBeNull();
    expect(fitVector([3, 4, 9], 2)).toEqual([0.6, 0.8]);
  });
});
