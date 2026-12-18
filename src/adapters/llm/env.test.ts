import { describe, expect, it } from "vitest";
import { RAG_EMBEDDING_MODEL, ragAiEnv, ragAiSettings } from "./env";

describe("RAG 설정 (환경변수)", () => {
  it("키와 답변 모델이 모두 있어야 한다", () => {
    expect(ragAiEnv({})).toBeNull();
    expect(ragAiEnv({ OPENROUTER_API_KEY: "k" })).toBeNull();
    expect(ragAiEnv({ RAG_MODEL: "m" })).toBeNull();
    expect(ragAiEnv({ OPENROUTER_API_KEY: " ", RAG_MODEL: "m" })).toBeNull();
    expect(ragAiEnv({ OPENROUTER_API_KEY: "k", RAG_MODEL: " m " })).toEqual({
      apiKey: "k",
      model: "m",
      fallbackModel: null,
      embeddingModel: RAG_EMBEDDING_MODEL,
    });
  });
  it("대체 답변 모델은 선택, 답변 모델과 같으면 쓰지 않는다", () => {
    expect(ragAiEnv({ OPENROUTER_API_KEY: "k", RAG_MODEL: "m", RAG_FALLBACK_MODEL: " f " })?.fallbackModel).toBe("f");
    expect(ragAiEnv({ OPENROUTER_API_KEY: "k", RAG_MODEL: "m", RAG_FALLBACK_MODEL: "m" })?.fallbackModel).toBeNull();
    expect(ragAiEnv({ OPENROUTER_API_KEY: "k", RAG_MODEL: "m", RAG_FALLBACK_MODEL: " " })?.fallbackModel).toBeNull();
  });
});

describe("관리자 화면 설정 요약 (T6.5)", () => {
  it("모델 ID와 설정 여부만 담고 키 값은 담지 않는다", () => {
    const s = ragAiSettings({
      OPENROUTER_API_KEY: "sk-secret-value",
      RAG_MODEL: " m ",
      RAG_FALLBACK_MODEL: "f",
      SUPABASE_SERVICE_ROLE_KEY: "service-secret",
    });
    expect(s).toEqual({ apiKeySet: true, model: "m", fallbackModel: "f", embeddingModel: RAG_EMBEDDING_MODEL, cacheKeySet: true });
    expect(JSON.stringify(s)).not.toMatch(/secret/);
  });
  it("비어 있으면 null·false (화면은 미설정)", () => {
    expect(ragAiSettings({ OPENROUTER_API_KEY: " ", RAG_FALLBACK_MODEL: " " })).toEqual({
      apiKeySet: false,
      model: null,
      fallbackModel: null,
      embeddingModel: RAG_EMBEDDING_MODEL,
      cacheKeySet: false,
    });
  });
  it("대체 모델이 답변 모델과 같으면 없음", () => {
    expect(ragAiSettings({ RAG_MODEL: "m", RAG_FALLBACK_MODEL: "m" }).fallbackModel).toBeNull();
  });
});
