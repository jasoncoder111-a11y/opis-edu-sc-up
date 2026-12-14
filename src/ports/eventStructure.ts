/** 사건 구조화 내용 읽기 포트 (F-LIB-03). 사람이 게시한 행만 돌려준다. */
import type { EventStructure } from "@/domain/eventStructure";

export interface EventStructureReader {
  /** eventId는 사건 폴더 이름(YYYY-MM-DD_호기). 로그인 전·읽기 실패면 null, 게시된 내용이 없으면 빈 구조 */
  getPublished(eventId: string): Promise<EventStructure | null>;
}
