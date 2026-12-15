/**
 * RAG 답변 캐시: DB 함수 rag_cache_get·rag_cache_put (마이그레이션 015, 017). 두 함수는 service_role만 부를 수 있다:
 * 학습자 세션으로 열면 남이 볼 답변을 지어 넣을 수 있기 때문이다. 그래서 서버 전용 키로 연다.
 *   SUPABASE_SERVICE_ROLE_KEY  서버 전용 (07_실행계획 K2). 없으면 캐시 없이 동작한다.
 * 캐시는 보조 기능이라 실패해도 답변 흐름을 막지 않는다 (읽기 실패 = 없음, 쓰기 실패 = 무시).
 */
import { createClient } from "@supabase/supabase-js";
import { sourceLabel, type RagSentence } from "@/domain/rag";
import type { RagCache } from "@/ports/ragLimits";
import { supabasePublicEnv } from "./env";

/**
 * 저장된 문장 배열 → 화면용 문장. 모양이 하나라도 다르면 null (캐시 없음으로 본다).
 * 인용에 사건(eventId·eventFolder·eventLabel)이 없는 예전 행도 여기서 걸러진다: 어느 사건의 쪽인지 모르는 답은 다시 보여 주지 않는다.
 */
export function toCachedSentences(value: unknown): RagSentence[] | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  const out: RagSentence[] = [];
  for (const s of value) {
    if (typeof s !== "object" || s === null) return null;
    const { text, citations } = s as Record<string, unknown>;
    if (typeof text !== "string" || text.trim() === "" || !Array.isArray(citations)) return null;
    const cs: RagSentence["citations"] = [];
    for (const c of citations) {
      if (typeof c !== "object" || c === null) return null;
      const { n, documentKind, page, eventId, eventFolder, eventLabel } = c as Record<string, unknown>;
      if (typeof n !== "number" || typeof page !== "number" || !Number.isInteger(page) || page < 1) return null;
      if (documentKind !== "investigation" && documentKind !== "grade") return null;
      if (typeof eventId !== "string" || typeof eventFolder !== "string" || typeof eventLabel !== "string") return null;
      if (eventId === "" || eventFolder === "" || eventLabel === "") return null;
      cs.push({ n, eventId, eventFolder, eventLabel, documentKind, page });
    }
    out.push({ text, citations: cs });
  }
  return out;
}

/** rag_cache.answer 열: 사람이 읽을 답변 글 (문장 + [사건 · 문서 쪽]) */
export function answerText(sentences: RagSentence[]): string {
  return sentences.map((s) => `${s.text} ${s.citations.map((c) => `[${sourceLabel(c)}]`).join("")}`.trim()).join(" ");
}

export function supabaseRagCache(env: Record<string, string | undefined> = process.env): RagCache | null {
  const pub = supabasePublicEnv();
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!pub || !serviceKey) return null;
  const db = createClient(pub.url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  return {
    async get(key) {
      try {
        const { data, error } = await db.rpc("rag_cache_get", { p_question: key.question, p_event_id: key.eventId });
        return error ? null : toCachedSentences(data);
      } catch {
        return null;
      }
    },
    async put(key, entry) {
      try {
        await db.rpc("rag_cache_put", {
          p_user: entry.userId,
          p_question: key.question,
          p_event_id: key.eventId,
          p_answer: answerText(entry.sentences),
          p_sentences: entry.sentences,
        });
      } catch {
        // 캐시 저장 실패는 답변에 영향을 주지 않는다
      }
    },
  };
}
