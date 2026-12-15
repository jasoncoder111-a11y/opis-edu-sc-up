import { describe, expect, it } from "vitest";
import { RAG_EMBEDDING_MODEL, ragAiEnv } from "./env";

describe("RAG 설정 (환경변수)", () => {
  it("키와 답변 모델이 모두 있어야 한다", () => {
    expect(ragAiEnv({})).toBeNull();
    expect(ragAiEnv({ OPENROUTER_API_KEY: "k" })).toBeNull();
    expect(ragAiEnv({ RAG_MODEL: "m" })).toBeNull();
    expect(ragAiEnv({ OPENROUTER_API_KEY: " ", RAG_MODEL: "m" })).toBeNull();
    expect(ragAiEnv({ OPENROUTER_API_KEY: "k", RAG_MODEL: " m " })).toEqual({ apiKey: "k", model: "m", embeddingModel: RAG_EMBEDDING_MODEL });
  });
});
