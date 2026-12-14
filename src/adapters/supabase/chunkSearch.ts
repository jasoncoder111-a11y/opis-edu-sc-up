/**
 * 청크 검색: DB 함수 search_chunks (마이그레이션 014, security invoker → 호출한 사용자의 RLS 그대로).
 * 함수가 아직 운영 DB에 없거나 로그인하지 않았으면 unavailable을 돌려준다.
 */
import { connection } from "next/server";
import { err, ok } from "@/domain/result";
import type { ChunkSearcher, FoundChunk } from "@/ports/chunkSearch";
import { createSupabaseServer } from "./server";

/** search_chunks 한 행 → 근거 청크. 모양이 다르면 null (그 행은 버린다) */
export function toFoundChunk(row: unknown): FoundChunk | null {
  if (typeof row !== "object" || row === null) return null;
  const r = row as Record<string, unknown>;
  const kind = r.document_kind;
  if (kind !== "investigation" && kind !== "grade") return null;
  if (typeof r.page !== "number" || !Number.isInteger(r.page) || r.page < 1) return null;
  if (typeof r.content !== "string" || r.content.trim() === "") return null;
  return { documentKind: kind, page: r.page, section: typeof r.section === "string" ? r.section : null, content: r.content };
}

export const supabaseChunkSearcher: ChunkSearcher = {
  async search(req) {
    await connection(); // 요청 시점에만 읽는다 (teamLeague.ts와 같은 이유)
    const supabase = await createSupabaseServer();
    if (!supabase) return err("unavailable", "검색을 쓸 수 없습니다");
    const { data, error } = await supabase.rpc("search_chunks", {
      p_query: req.query,
      p_embedding: req.embedding ? `[${req.embedding.join(",")}]` : null,
      p_event_id: req.eventId ?? null,
      p_limit: req.limit ?? 8,
    });
    if (error) return err("unavailable", "검색에 실패했습니다");
    const rows = Array.isArray(data) ? data : [];
    return ok(rows.map(toFoundChunk).filter((c): c is FoundChunk => c !== null));
  },
};
