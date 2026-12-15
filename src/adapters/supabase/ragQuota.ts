/**
 * RAG 일일 한도: DB 함수 rag_use()·rag_remaining() (마이그레이션 015, security definer, 로그인한 본인 것만).
 * 함수가 아직 없거나 세션이 없으면 unavailable → 라우트가 "잠시 후 다시" 안내.
 */
import { connection } from "next/server";
import { err, ok } from "@/domain/result";
import type { RagQuota } from "@/ports/ragLimits";
import { createSupabaseServer } from "./server";

async function client() {
  await connection(); // 요청 시점에만 읽는다 (teamLeague.ts와 같은 이유)
  return createSupabaseServer();
}

export const supabaseRagQuota: RagQuota = {
  async use() {
    const supabase = await client();
    if (!supabase) return err("unavailable", "한도를 확인할 수 없습니다");
    const { data, error } = await supabase.rpc("rag_use");
    const row = Array.isArray(data) ? (data[0] as Record<string, unknown> | undefined) : undefined;
    if (error || !row || typeof row.remaining !== "number") return err("unavailable", "한도를 확인할 수 없습니다");
    return ok({ allowed: row.allowed === true, remaining: row.remaining });
  },
  async remaining() {
    const supabase = await client();
    if (!supabase) return err("unavailable", "한도를 확인할 수 없습니다");
    const { data, error } = await supabase.rpc("rag_remaining");
    if (error || typeof data !== "number") return err("unavailable", "한도를 확인할 수 없습니다");
    return ok(data);
  },
};
