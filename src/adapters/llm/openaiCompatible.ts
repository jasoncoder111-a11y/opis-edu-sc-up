/**
 * OpenAI 호환 Chat Completions 어댑터 (04_TRD 14.1, 03_PRD F-AI-04). OpenRouter·사내망(vLLM, Ollama 등) 공통.
 * 서버(라우트)에서만 쓴다. 키는 호출하는 쪽이 넘기고, 오류 메시지·로그에 키와 응답 본문을 남기지 않는다.
 * 실패는 throw 대신 Result로 돌려준다 (파이프라인 pipeline/ai/openai_compat.py와 같은 분류).
 */
import { usageFrom } from "@/domain/aiCallLog";
import { err, ok, type Result } from "@/domain/result";
import type { TextGenerator } from "@/ports/llm";

export const DEFAULT_BASE_URL = "https://openrouter.ai/api/v1";

export interface OpenAICompatibleOptions {
  model: string;
  apiKey: string;
  baseUrl?: string;
  /** 한 번 호출의 제한 시간 (기본 30초: 화면에서 기다리는 호출이다) */
  timeoutMs?: number;
  temperature?: number;
  fetch?: typeof fetch;
}

/** POST 하고 JSON 본문을 돌려준다. 생성·임베딩 어댑터가 같이 쓴다 */
export async function postJson(
  opts: { apiKey: string; baseUrl?: string; timeoutMs?: number; fetch?: typeof fetch },
  path: string,
  body: unknown,
): Promise<Result<unknown>> {
  const doFetch = opts.fetch ?? fetch;
  let res: Response;
  // 키 없는 사내망 엔드포인트(Ollama 등)는 Authorization 없이 보낸다
  const headers: Record<string, string> = { "Content-Type": "application/json", "X-Title": "OPIS-EDU" };
  if (opts.apiKey) headers.Authorization = `Bearer ${opts.apiKey}`;
  try {
    res = await doFetch(`${(opts.baseUrl ?? DEFAULT_BASE_URL).replace(/\/+$/, "")}${path}`, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(opts.timeoutMs ?? 30_000),
    });
  } catch (e) {
    const name = e instanceof Error ? e.name : "";
    if (name === "TimeoutError" || name === "AbortError") return err("timeout", "응답 시간 초과");
    return err("unavailable", "연결 실패");
  }
  if (res.status === 429) return err("rate_limit", "요청 한도 초과(429)");
  if (!res.ok) return err("unavailable", res.status >= 500 ? `서버 오류(${res.status})` : `요청 거부(${res.status})`);
  let data: unknown;
  try {
    data = await res.json();
  } catch {
    return err("bad_output", "JSON이 아닌 응답");
  }
  // OpenRouter는 200 안에 error를 담아 보내기도 한다
  if (isRecord(data) && data.error) {
    const code = isRecord(data.error) ? data.error.code : undefined;
    return code === 429 ? err("rate_limit", "요청 한도 초과(본문)") : err("unavailable", "제공자 오류");
  }
  return ok(data);
}

export function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

export function openAICompatibleGenerator(opts: OpenAICompatibleOptions): TextGenerator {
  return {
    async generate(req) {
      const body: Record<string, unknown> = {
        model: opts.model,
        messages: [
          { role: "system", content: req.system },
          { role: "user", content: req.prompt },
        ],
        temperature: opts.temperature ?? 0.2,
      };
      if (req.jsonSchema) body.response_format = { type: "json_object" };
      const r = await postJson(opts, "/chat/completions", body);
      if (!r.ok) return r;
      const data = r.value;
      const choices = isRecord(data) && Array.isArray(data.choices) ? data.choices : [];
      const message = isRecord(choices[0]) ? choices[0].message : undefined;
      const text = isRecord(message) ? message.content : undefined;
      if (typeof text !== "string") return err("bad_output", "choices가 없는 응답");
      if (text.trim() === "") return err("bad_output", "빈 응답");
      const model = isRecord(data) && typeof data.model === "string" && data.model ? data.model : opts.model;
      // 토큰 수(usage)가 있으면 호출 기록(ai_call_logs)에 쓴다. 응답 본문은 넘기지 않는다
      return ok({ text, model, usage: usageFrom(data) });
    },
  };
}
