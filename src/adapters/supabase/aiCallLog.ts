/**
 * AI 호출 기록·캐시 적중 저장 (T6.5): DB 함수 log_ai_calls·rag_cache_count (마이그레이션 034). 두 함수는 service_role만 부를 수 있다:
 * 학습자 세션으로 열면 누구나 기록을 지어 넣을 수 있기 때문이다. 그래서 답변 캐시(ragCache.ts)와 같은 서버 전용 키로 연다.
 *   SUPABASE_SERVICE_ROLE_KEY  서버 전용. 없으면 null → 기록하지 않는다 (답변은 그대로).
 * 기록은 보조 기능이라 실패해도 답변에 영향을 주지 않는다: 예외를 삼키고 오류 코드만 서버 로그에 남긴다.
 * 넘기는 값은 toCallLogRows가 고른 열(용도·성공/오류·지연·토큰 수·오류 코드)과 캐시 적중·빗나감 수뿐이다.
 */
import { createClient } from "@supabase/supabase-js";
import { toCallLogRows, type AiUsageLog } from "@/domain/aiCallLog";
import { supabasePublicEnv } from "./env";

export interface AiUsageWriter {
  /** 응답을 보낸 뒤 부른다. 절대 throw하지 않는다 */
  write(log: AiUsageLog): Promise<void>;
}

function warn(what: string, code: unknown): void {
  // 오류 메시지·값은 남기지 않는다 (코드만)
  console.warn(`[ai-usage] ${what} 기록 실패: ${typeof code === "string" && /^[A-Za-z0-9_]{1,20}$/.test(code) ? code : "unknown"}`);
}

export function supabaseAiUsageWriter(env: Record<string, string | undefined> = process.env): AiUsageWriter | null {
  const pub = supabasePublicEnv();
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!pub || !serviceKey) return null;
  const db = createClient(pub.url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  return {
    async write(log) {
      const rows = toCallLogRows(log);
      if (rows.length > 0) {
        try {
          const { error } = await db.rpc("log_ai_calls", { p_rows: rows });
          if (error) warn("호출", error.code);
        } catch {
          warn("호출", "exception");
        }
      }
      if (log.cacheHits > 0 || log.cacheMisses > 0) {
        try {
          const { error } = await db.rpc("rag_cache_count", { p_hits: log.cacheHits, p_misses: log.cacheMisses });
          if (error) warn("캐시", error.code);
        } catch {
          warn("캐시", "exception");
        }
      }
    },
  };
}
