/**
 * AI 호출 로그·한도 대시보드 (T6.5, PRD F-AI-05, 04_TRD 8절 "호출 로그: 성공률, 지연, 토큰, 오류"). 순수 함수.
 * 값은 DB 함수 admin_ai_usage(관리자만, 030)가 모아 센 것이다: 사용자 id·이메일·질문·답변은 없다.
 * 날짜는 서울 기준 "YYYY-MM-DD", 범위는 최근 7일(오늘 포함).
 */
import { RAG_DAILY_LIMIT } from "./rag";

export const AI_USAGE_DAYS = 7;

/** RAG 일일 한도(rag_usage): 그날 한도를 쓴 호출 수(캐시로 답한 것은 세지 않음)·쓴 사람 수·한도를 다 쓴 사람 수 */
export interface RagUsageDay {
  day: string;
  calls: number;
  users: number;
  atLimit: number;
}

/** AI 호출 기록(ai_call_logs) 날짜·용도별 합 */
export interface AiCallDay {
  day: string;
  /** 비어 있으면 "" */
  purpose: string;
  calls: number;
  errors: number;
  latencyMsSum: number;
  /** 지연이 적힌 행 수 */
  latencyN: number;
  tokensIn: number;
  tokensOut: number;
}

export interface AiCallError {
  at: string;
  purpose: string | null;
  status: string | null;
  /** 200자까지 */
  error: string;
}

/** 답변 캐시 적중(rag_cache_stats, 034): 그날 캐시를 찾은 요청 중 맞은 수·빗나간 수 */
export interface CacheDay {
  day: string;
  hits: number;
  misses: number;
}

export interface AiUsageSnapshot {
  today: string;
  ragDays: RagUsageDay[];
  /** 오늘 사람별 사용 횟수(누구인지 없이, 많은 순) */
  ragTodayCounts: number[];
  cacheEntries: number;
  cacheNew7d: number;
  /** 날짜별 캐시 적중. 034 적용 전 DB면 null (적중률을 셀 수 없음) */
  cacheDays: CacheDay[] | null;
  callDays: AiCallDay[];
  recentErrors: AiCallError[];
}

/** today를 끝으로 하는 n일 (오래된 날 → 오늘) */
export function recentDays(today: string, n: number = AI_USAGE_DAYS): string[] {
  const end = Date.parse(`${today}T00:00:00Z`);
  if (Number.isNaN(end)) return [];
  return Array.from({ length: n }, (_, i) => new Date(end - (n - 1 - i) * 86_400_000).toISOString().slice(0, 10));
}

/** 기록이 없는 날은 0으로 채운 최근 7일 (오래된 날 → 오늘) */
export function fillRagDays(today: string, days: RagUsageDay[]): RagUsageDay[] {
  const byDay = new Map(days.map((d) => [d.day, d]));
  return recentDays(today).map((day) => byDay.get(day) ?? { day, calls: 0, users: 0, atLimit: 0 });
}

export interface LimitBucket {
  label: string;
  users: number;
}

/**
 * 오늘 사람별 사용 횟수를 구간으로 (1~5회 · 6~10회 · 11~(한도-1)회 · 한도 다 씀).
 * 0회(행 없음)는 세지 않는다: 한 번도 묻지 않은 사람은 rag_usage에 행이 없다.
 */
export function limitBuckets(counts: number[], limit: number = RAG_DAILY_LIMIT): LimitBucket[] {
  const ranges: [number, number, string][] = [
    [1, 5, "1~5회"],
    [6, 10, "6~10회"],
    [11, limit - 1, `11~${limit - 1}회`],
  ];
  const buckets = ranges.map(([lo, hi, label]) => ({ label, users: counts.filter((c) => c >= lo && c <= hi).length }));
  buckets.push({ label: `${limit}회 (한도 다 씀)`, users: counts.filter((c) => c >= limit).length });
  return buckets;
}

export interface AiCallTotal {
  /** 비어 있으면 "" */
  purpose: string;
  calls: number;
  errors: number;
  /** 성공률(%) — 호출이 없으면 null */
  successRate: number | null;
  /** 지연이 적힌 호출의 평균(ms) — 없으면 null */
  avgLatencyMs: number | null;
  tokensIn: number;
  tokensOut: number;
}

function total(purpose: string, rows: AiCallDay[]): AiCallTotal {
  const calls = rows.reduce((s, r) => s + r.calls, 0);
  const errors = rows.reduce((s, r) => s + r.errors, 0);
  const latencySum = rows.reduce((s, r) => s + r.latencyMsSum, 0);
  const latencyN = rows.reduce((s, r) => s + r.latencyN, 0);
  return {
    purpose,
    calls,
    errors,
    successRate: successRate(calls, errors),
    avgLatencyMs: latencyN > 0 ? Math.round(latencySum / latencyN) : null,
    tokensIn: rows.reduce((s, r) => s + r.tokensIn, 0),
    tokensOut: rows.reduce((s, r) => s + r.tokensOut, 0),
  };
}

/** 7일 합: 용도별(호출 많은 순, 같으면 이름순) + 전체 */
export function callTotals(days: AiCallDay[]): { byPurpose: AiCallTotal[]; all: AiCallTotal } {
  const purposes = [...new Set(days.map((d) => d.purpose))];
  const byPurpose = purposes
    .map((p) => total(p, days.filter((d) => d.purpose === p)))
    .sort((a, b) => b.calls - a.calls || a.purpose.localeCompare(b.purpose));
  return { byPurpose, all: total("", days) };
}

/** 날짜별 호출 수(용도 합), 기록이 없는 날은 0 (오래된 날 → 오늘) */
export function callsPerDay(today: string, days: AiCallDay[]): { day: string; calls: number; errors: number }[] {
  return recentDays(today).map((day) => {
    const rows = days.filter((d) => d.day === day);
    return { day, calls: rows.reduce((s, r) => s + r.calls, 0), errors: rows.reduce((s, r) => s + r.errors, 0) };
  });
}

/** 성공률(%, 정수 반올림). 호출이 없으면 null */
export function successRate(calls: number, errors: number): number | null {
  if (calls <= 0) return null;
  return Math.round(((calls - Math.min(errors, calls)) / calls) * 100);
}

export const PURPOSE_NAME: Record<string, string> = {
  rag: "AI 조사관 답변",
  generate: "사전 생성",
  evaluate: "평가(검수루프)",
  embedding: "임베딩",
  vision: "그림 설명",
};

export function purposeName(purpose: string | null): string {
  if (!purpose) return "용도 없음";
  return PURPOSE_NAME[purpose] ?? purpose;
}

/** 7일 캐시 적중 합과 적중률(%, 정수 반올림). 찾은 요청이 없으면 적중률 null */
export function cacheHitTotals(days: CacheDay[]): { hits: number; misses: number; hitRate: number | null } {
  const hits = days.reduce((s, d) => s + d.hits, 0);
  const misses = days.reduce((s, d) => s + d.misses, 0);
  const lookups = hits + misses;
  return { hits, misses, hitRate: lookups > 0 ? Math.round((hits / lookups) * 100) : null };
}

/** 숫자 표시 (천 단위 쉼표) */
export function formatCount(n: number): string {
  return n.toLocaleString("ko-KR");
}

/** 값이 없으면 "—" */
export function formatOrDash(value: number | null, unit: string): string {
  return value === null ? "—" : `${formatCount(value)}${unit}`;
}

/** 모든 수가 0인지 (빈 화면 안내용) */
export function isEmptyUsage(u: AiUsageSnapshot): boolean {
  return u.ragDays.length === 0 && u.ragTodayCounts.length === 0 && u.cacheEntries === 0 && (u.cacheDays ?? []).length === 0 && u.callDays.length === 0 && u.recentErrors.length === 0;
}

/** 기록 시각(ISO) → 서울 "MM.DD HH:mm". 읽지 못하면 원문 그대로 */
export function formatSeoulTime(iso: string): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return iso;
  const kst = new Date(t + 9 * 3_600_000).toISOString(); // 서울은 일광절약시간이 없다
  return `${kst.slice(5, 7)}.${kst.slice(8, 10)} ${kst.slice(11, 16)}`;
}
