/**
 * AI 프로필 연결 테스트 (T6.4, 03_PRD F-AI-03, 04_TRD 8절 "서버 라우트에서 짧은 요청 전송 → 지연·성공 여부").
 * OpenAI 호환 형식으로 아주 짧은 요청 하나를 보낸다: 대화 모델은 max_tokens 1, 임베딩 모델은 글자 하나.
 * 서버에서만 쓴다. 키는 인자로만 받고 결과·오류 문구에 키와 응답 본문을 남기지 않는다 (postJson과 같은 분류).
 */
import { err, ok, type Result } from "@/domain/result";
import { isRecord, postJson } from "./openaiCompatible";

export const CONNECTION_TEST_TIMEOUT_MS = 15_000;

export async function testAiConnection(opts: {
  baseUrl: string;
  /** 키 없는 사내망 엔드포인트는 null */
  apiKey: string | null;
  model: string;
  kind: "chat" | "embedding";
  fetch?: typeof fetch;
  now?: () => number;
}): Promise<Result<{ latencyMs: number }>> {
  const now = opts.now ?? (() => performance.now());
  const call = { apiKey: opts.apiKey ?? "", baseUrl: opts.baseUrl, timeoutMs: CONNECTION_TEST_TIMEOUT_MS, fetch: opts.fetch };
  const started = now();
  const r =
    opts.kind === "embedding"
      ? await postJson(call, "/embeddings", { model: opts.model, input: ["연결 테스트"] })
      : await postJson(call, "/chat/completions", {
          model: opts.model,
          messages: [{ role: "user", content: "ping" }],
          max_tokens: 1,
        });
  const latencyMs = Math.max(0, Math.round(now() - started));
  if (!r.ok) return r;
  const list = isRecord(r.value) ? (opts.kind === "embedding" ? r.value.data : r.value.choices) : undefined;
  if (!Array.isArray(list) || list.length === 0) return err("bad_output", "OpenAI 호환 응답이 아니에요");
  return ok({ latencyMs });
}
