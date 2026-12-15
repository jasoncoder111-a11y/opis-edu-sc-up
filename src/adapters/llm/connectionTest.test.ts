/** 연결 테스트: 요청 모양·결과 분류·키 비노출 (네트워크 없음, fetch 주입) */
import { describe, expect, it } from "vitest";
import { testAiConnection } from "./connectionTest";

const KEY = "sk-very-secret-key-9876";

function fake(status: number, body: unknown, seen: { url?: string; init?: RequestInit } = {}): typeof fetch {
  return (async (url: RequestInfo | URL, init?: RequestInit) => {
    Object.assign(seen, { url: String(url), init });
    return new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
  }) as typeof fetch;
}

function clock(...times: number[]) {
  return () => times.shift() ?? 0;
}

describe("testAiConnection", () => {
  it("대화 모델: /chat/completions에 max_tokens 1, 지연 ms를 돌려준다", async () => {
    const seen: { url?: string; init?: RequestInit } = {};
    const r = await testAiConnection({
      baseUrl: "https://openrouter.ai/api/v1",
      apiKey: KEY,
      model: "m",
      kind: "chat",
      fetch: fake(200, { choices: [{ message: { content: "p" } }] }, seen),
      now: clock(1000, 1234.4),
    });
    expect(r).toEqual({ ok: true, value: { latencyMs: 234 } });
    expect(seen.url).toBe("https://openrouter.ai/api/v1/chat/completions");
    expect(JSON.parse(String(seen.init?.body))).toMatchObject({ model: "m", max_tokens: 1 });
    expect(new Headers(seen.init?.headers).get("authorization")).toBe(`Bearer ${KEY}`);
  });

  it("임베딩 모델: /embeddings", async () => {
    const seen: { url?: string } = {};
    const r = await testAiConnection({
      baseUrl: "http://10.0.0.5:8000/v1",
      apiKey: KEY,
      model: "e",
      kind: "embedding",
      fetch: fake(200, { data: [{ embedding: [0.1] }] }, seen),
    });
    expect(r.ok).toBe(true);
    expect(seen.url).toBe("http://10.0.0.5:8000/v1/embeddings");
  });

  it("키 없는 사내망 엔드포인트는 Authorization 없이 보낸다", async () => {
    const seen: { init?: RequestInit } = {};
    await testAiConnection({ baseUrl: "http://llm.local/v1", apiKey: null, model: "m", kind: "chat", fetch: fake(200, { choices: [{}] }, seen) });
    expect(new Headers(seen.init?.headers).has("authorization")).toBe(false);
  });

  it.each([
    [401, { error: { message: `bad key ${KEY}` } }, "unavailable", "요청 거부(401)"],
    [429, {}, "rate_limit", "요청 한도 초과(429)"],
    [503, "down", "unavailable", "서버 오류(503)"],
    [200, { foo: 1 }, "bad_output", "OpenAI 호환 응답이 아니에요"],
    [200, { error: { code: 401, message: KEY } }, "unavailable", "제공자 오류"],
  ])("HTTP %i → %s, 문구에 키·본문 없음", async (status, body, code, message) => {
    const r = await testAiConnection({ baseUrl: "https://x.test/v1", apiKey: KEY, model: "m", kind: "chat", fetch: fake(status, body) });
    expect(r).toEqual({ ok: false, code, message });
    expect(JSON.stringify(r)).not.toContain(KEY);
  });

  it("연결 실패·시간 초과", async () => {
    const boom = (async () => {
      throw new TypeError(`fetch failed ${KEY}`);
    }) as typeof fetch;
    const r = await testAiConnection({ baseUrl: "https://x.test/v1", apiKey: KEY, model: "m", kind: "chat", fetch: boom });
    expect(r).toEqual({ ok: false, code: "unavailable", message: "연결 실패" });
    const slow = (async () => {
      throw new DOMException("t", "TimeoutError");
    }) as typeof fetch;
    const t = await testAiConnection({ baseUrl: "https://x.test/v1", apiKey: KEY, model: "m", kind: "chat", fetch: slow });
    expect(t).toEqual({ ok: false, code: "timeout", message: "응답 시간 초과" });
  });
});
