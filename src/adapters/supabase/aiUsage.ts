/**
 * AI 호출 로그·한도 대시보드 (T6.5): DB 함수 admin_ai_usage (마이그레이션 030, security definer, 관리자만, 모아 센 값만).
 * 관리자 세션으로 부른다 (서비스 롤 키 없음). 사용자 id·질문·답변은 DB 함수가 내보내지 않는다.
 */
import type { AiCallDay, AiCallError, AiUsageSnapshot, CacheDay, RagUsageDay } from "@/domain/aiUsage";
import { adminSession } from "./adminSession";

/** denied: 관리자 아님·로그인 전, notReady: 030이 아직 적용되지 않음 */
export type AiUsageLoad = { status: "ok"; usage: AiUsageSnapshot } | { status: "denied" } | { status: "notReady" };

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

function num(v: unknown): number | null {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) && n >= 0 ? n : null;
}

function rows(v: unknown): Record<string, unknown>[] | null {
  if (!Array.isArray(v)) return null;
  return v.every((r) => typeof r === "object" && r !== null) ? (v as Record<string, unknown>[]) : null;
}

/** DB 함수가 돌려준 jsonb → 화면용 값. 모양이 다르면 null (화면이 "불러오지 못함") */
export function toAiUsage(value: unknown): AiUsageSnapshot | null {
  if (typeof value !== "object" || value === null) return null;
  const v = value as Record<string, unknown>;
  if (typeof v.today !== "string" || !ISO_DAY.test(v.today)) return null;

  const ragRows = rows(v.rag_days);
  const callRows = rows(v.call_days);
  const errorRows = rows(v.recent_errors);
  const counts = Array.isArray(v.rag_today_counts) ? v.rag_today_counts.map(num) : null;
  const cacheEntries = num(v.cache_entries);
  const cacheNew7d = num(v.cache_new_7d);
  if (!ragRows || !callRows || !errorRows || !counts || counts.some((c) => c === null) || cacheEntries === null || cacheNew7d === null) {
    return null;
  }

  const ragDays: RagUsageDay[] = [];
  for (const r of ragRows) {
    const calls = num(r.calls), users = num(r.users), atLimit = num(r.at_limit);
    if (typeof r.day !== "string" || !ISO_DAY.test(r.day) || calls === null || users === null || atLimit === null) return null;
    ragDays.push({ day: r.day, calls, users, atLimit });
  }
  const callDays: AiCallDay[] = [];
  for (const r of callRows) {
    const calls = num(r.calls), errors = num(r.errors), latencyMsSum = num(r.latency_ms_sum), latencyN = num(r.latency_n);
    const tokensIn = num(r.tokens_in), tokensOut = num(r.tokens_out);
    if (typeof r.day !== "string" || !ISO_DAY.test(r.day) || typeof r.purpose !== "string") return null;
    if (calls === null || errors === null || latencyMsSum === null || latencyN === null || tokensIn === null || tokensOut === null) return null;
    callDays.push({ day: r.day, purpose: r.purpose, calls, errors, latencyMsSum, latencyN, tokensIn, tokensOut });
  }
  // cache_days는 034에서 더했다. 키가 없으면(030만 적용) null, 있는데 모양이 다르면 전체를 읽지 못함
  let cacheDays: CacheDay[] | null = null;
  if (v.cache_days !== undefined) {
    const cacheRows = rows(v.cache_days);
    if (!cacheRows) return null;
    cacheDays = [];
    for (const r of cacheRows) {
      const hits = num(r.hits), misses = num(r.misses);
      if (typeof r.day !== "string" || !ISO_DAY.test(r.day) || hits === null || misses === null) return null;
      cacheDays.push({ day: r.day, hits, misses });
    }
  }
  const recentErrors: AiCallError[] = [];
  for (const r of errorRows) {
    if (typeof r.at !== "string" || typeof r.error !== "string") return null;
    recentErrors.push({
      at: r.at,
      purpose: typeof r.purpose === "string" ? r.purpose : null,
      status: typeof r.status === "string" ? r.status : null,
      error: r.error,
    });
  }
  return { today: v.today, ragDays, ragTodayCounts: counts as number[], cacheEntries, cacheNew7d, cacheDays, callDays, recentErrors };
}

export const supabaseAiUsage = {
  async load(): Promise<AiUsageLoad> {
    const supabase = await adminSession();
    if (!supabase) return { status: "denied" };
    const { data, error } = await supabase.rpc("admin_ai_usage");
    if (error) {
      if (error.code === "42501") return { status: "denied" }; // 그 사이 관리자에서 내려간 경우
      if (error.code === "PGRST202") return { status: "notReady" }; // 함수 없음 (030 적용 전)
      throw new Error("AI 사용량을 불러오지 못했어요");
    }
    const usage = toAiUsage(data);
    if (!usage) throw new Error("AI 사용량을 불러오지 못했어요");
    return { status: "ok", usage };
  },
};
