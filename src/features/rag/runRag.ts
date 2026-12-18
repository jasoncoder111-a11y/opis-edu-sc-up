/**
 * RAG 유스케이스 (04_TRD 7절·14.2 DIP): 질문 임베딩 → 하이브리드 검색 → 근거로 답변 → 인용 검증.
 * 포트만 받는다. 어떤 제공자·DB인지는 모른다. 답변 모델이 실패하면 대체 모델로 한 번 더 답한다 (T4.4 대체 프로필).
 * 일일 한도·캐시는 라우트 처리(ragRequest.ts)에서 다룬다.
 * log가 있으면 임베딩(용도 embedding)·답변(용도 rag) 호출마다 한 줄 남긴다 (T6.5, ai_call_logs).
 */
import { err, type Result } from "@/domain/result";
import { normalizeQuestion, numberSources, RAG_MAX_SOURCES } from "@/domain/rag";
import type { AiUsageLog } from "@/domain/aiCallLog";
import type { ChunkSearcher } from "@/ports/chunkSearch";
import type { Embedder, TextGenerator } from "@/ports/llm";
import { answerWithCitations, type RagReply } from "./answer";
import { timedCall } from "./callLog";

export interface RagDeps {
  /** 없으면(미설정) 키워드 검색만 한다 */
  embedder: Embedder | null;
  searcher: ChunkSearcher;
  generator: TextGenerator;
  /** 대체 답변 모델 (04_TRD 7절 "실패 시 대체 프로필"). 없으면 null */
  fallbackGenerator?: TextGenerator | null;
}

export interface RagResult extends RagReply {
  /** 임베딩 없이 키워드만으로 찾았다 (임베딩 장애·미설정) */
  keywordOnly: boolean;
}

export async function runRag(
  deps: RagDeps,
  req: { question: string; eventId?: string | null },
  log?: AiUsageLog,
): Promise<Result<RagResult>> {
  const question = normalizeQuestion(req.question);
  if (question === null) return err("bad_output", "질문이 비어 있습니다");

  // 임베딩이 실패해도 멈추지 않는다: 키워드·트라이그램 검색만으로 진행한다
  let embedding: number[] | null = null;
  if (deps.embedder) {
    const embedder = deps.embedder;
    const { result: e } = await timedCall(log, "embedding", () => embedder.embed([question]));
    if (e.ok && e.value.vectors.length === 1) embedding = e.value.vectors[0];
  }

  const found = await deps.searcher.search({ query: question, embedding, eventId: req.eventId ?? null, limit: RAG_MAX_SOURCES });
  if (!found.ok) return found;

  const sources = numberSources(found.value);
  let reply = await answerWithCitations(deps.generator, question, sources, log);
  // 검색은 다시 하지 않는다: 같은 근거로 대체 모델에게 묻는다 (장애·인용 검증 실패 모두)
  if (!reply.ok && deps.fallbackGenerator) reply = await answerWithCitations(deps.fallbackGenerator, question, sources, log);
  if (!reply.ok) return reply;
  return { ok: true, value: { ...reply.value, keywordOnly: embedding === null } };
}
