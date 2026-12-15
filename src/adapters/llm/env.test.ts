import { describe, expect, it } from "vitest";
import { RAG_EMBEDDING_MODEL, ragAiEnv } from "./env";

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
