/**
 * AI 호출 기록·캐시 적중 집계 (T6.5, 04_TRD 4절 ai_call_logs·8절 "호출 로그: 성공률, 지연, 토큰, 오류"). 순수 함수.
 * 한 요청 동안 메모리에 모았다가 응답을 보낸 뒤 한 번에 쓴다(라우트의 after). 기록이 실패해도 답변에는 영향이 없다.
 * 담는 것: 용도·성공/오류·지연(ms)·토큰 수·짧은 오류 코드뿐. 질문·답변·사용자 id·이메일·키·응답 본문은 담지 않는다.
 */
import type { ErrorCode } from "./result";

/** RAG 라우트가 부르는 모델 용도 (ai_profiles.purpose의 일부) */
export type AiCallPurpose = "rag" | "embedding";
/** 오류 코드: 어댑터 분류(ErrorCode) + 답은 왔지만 인용 검증에 떨어짐(bad_citation) */
export type AiCallErrorCode = ErrorCode | "bad_citation";

export interface AiTokenUsage {
  /** 입력 토큰 (응답의 usage.prompt_tokens). 제공자가 주지 않으면 null */
  tokensIn: number | null;
  /** 출력 토큰 (usage.completion_tokens). 임베딩·미제공은 null */
  tokensOut: number | null;
}

/** 모델 호출 한 번 = ai_call_logs 한 행 */
export interface AiCallEntry extends AiTokenUsage {
  purpose: AiCallPurpose;
  status: "ok" | "error";
  latencyMs: number;
  /** status가 error일 때만 */
  error: AiCallErrorCode | null;
}

/** 한 요청의 기록. 캐시는 몇 번 찾았고 몇 번 맞았는지만 센다 (질문·사용자 없이) */
export interface AiUsageLog {
  calls: AiCallEntry[];
  cacheHits: number;
  cacheMisses: number;
}

/** 한 요청에서 쓰는 최대 행 수 (임베딩 1 + 답변 2 + 대체 답변 2 = 5, 여유를 두고 10) */
export const MAX_CALLS_PER_REQUEST = 10;
/** 지연 상한 (10분). 넘는 값은 시계 이상으로 보고 상한으로 자른다 */
export const MAX_LATENCY_MS = 600_000;

export function emptyUsageLog(): AiUsageLog {
  return { calls: [], cacheHits: 0, cacheMisses: 0 };
}

export function hasUsage(log: AiUsageLog): boolean {
  return log.calls.length > 0 || log.cacheHits > 0 || log.cacheMisses > 0;
}

/** 응답의 토큰 수 → 0 이상 정수. 아니면 null */
export function tokenCount(v: unknown): number | null {
  return typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 2_147_483_647 ? v : null;
}

/** OpenAI 호환 응답의 usage → 토큰 수. 없거나 모양이 다르면 null */
export function usageFrom(data: unknown): AiTokenUsage {
  const usage = typeof data === "object" && data !== null ? (data as Record<string, unknown>).usage : undefined;
  if (typeof usage !== "object" || usage === null) return { tokensIn: null, tokensOut: null };
  const u = usage as Record<string, unknown>;
  return { tokensIn: tokenCount(u.prompt_tokens), tokensOut: tokenCount(u.completion_tokens) };
}

const PURPOSES: readonly AiCallPurpose[] = ["rag", "embedding"];
const ERROR_CODES: readonly AiCallErrorCode[] = ["rate_limit", "timeout", "bad_output", "unavailable", "bad_citation"];

/** DB 함수 log_ai_calls(034)에 넘길 행 */
export interface AiCallLogRow {
  purpose: AiCallPurpose;
  status: "ok" | "error";
  latency_ms: number;
  tokens_in: number | null;
  tokens_out: number | null;
  error: AiCallErrorCode | null;
}

/**
 * 기록 → 저장할 행. 정해진 열만 골라 담는다(허용 목록): 다른 값이 섞여 들어와도 저장되지 않는다.
 * 용도·오류 코드가 목록 밖이면 그 행은 버린다. 최대 MAX_CALLS_PER_REQUEST행.
 */
export function toCallLogRows(log: AiUsageLog): AiCallLogRow[] {
  const rows: AiCallLogRow[] = [];
  for (const c of log.calls.slice(0, MAX_CALLS_PER_REQUEST)) {
    if (!PURPOSES.includes(c.purpose)) continue;
    const isError = c.status === "error";
    const error = isError ? c.error : null;
    if (isError && (error === null || !ERROR_CODES.includes(error))) continue;
    const latency = Number.isFinite(c.latencyMs) ? Math.min(Math.max(Math.round(c.latencyMs), 0), MAX_LATENCY_MS) : 0;
    rows.push({
      purpose: c.purpose,
      status: isError ? "error" : "ok",
      latency_ms: latency,
      tokens_in: tokenCount(c.tokensIn),
      tokens_out: tokenCount(c.tokensOut),
      error,
    });
  }
  return rows;
}
