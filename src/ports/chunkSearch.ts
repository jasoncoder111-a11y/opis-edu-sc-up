/** 보고서 청크 검색 포트 (RAG, 04_TRD 7절). 로그인한 사용자 권한(RLS)으로 찾는다: 학습자는 게시된 사건의 청크만. */
import type { Result } from "@/domain/result";
import type { RagSource } from "@/domain/rag";

/** 근거 청크. 어느 사건의 보고서인지(eventId·eventFolder·eventLabel)를 함께 갖는다 */
export type FoundChunk = Omit<RagSource, "n">;

/**
 * 앱 사건 id(폴더명, `/events/[id]`의 id) → 사건 DB id. 사용자 권한(RLS)으로 찾는다.
 * 없거나 볼 수 없는 사건이면 null (그때는 사건 우선 없이 검색한다).
 */
export type EventIdResolver = (eventFolder: string) => Promise<string | null>;

export interface ChunkSearcher {
  /**
   * 점수순으로 돌려준다. embedding이 null이면 키워드만으로 찾는다 (임베딩 장애 시).
   * eventId는 지금 보고 있는 사건(DB id): 그 사건의 청크를 우선한다 (다른 사건을 막지는 않는다).
   */
  search(req: { query: string; embedding: number[] | null; eventId?: string | null; limit?: number }): Promise<
    Result<FoundChunk[]>
  >;
}
