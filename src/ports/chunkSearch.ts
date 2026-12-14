/** 보고서 청크 검색 포트 (RAG, 04_TRD 7절). 로그인한 사용자 권한(RLS)으로 찾는다: 학습자는 게시된 사건의 청크만. */
import type { Result } from "@/domain/result";
import type { RagSource } from "@/domain/rag";

export type FoundChunk = Omit<RagSource, "n">;

export interface ChunkSearcher {
  /**
   * 점수순으로 돌려준다. embedding이 null이면 키워드만으로 찾는다 (임베딩 장애 시).
   * eventId는 지금 보고 있는 사건(DB id): 그 사건의 청크를 우선한다.
   */
  search(req: { query: string; embedding: number[] | null; eventId?: string | null; limit?: number }): Promise<
    Result<FoundChunk[]>
  >;
}
