/**
 * RAG 일일 한도·답변 캐시 포트 (T4.4, 04_TRD 7절). 실제 규칙(하루 20회, 서울 날짜, 저장 조건)은 DB 함수가 지킨다.
 */
import type { Result } from "@/domain/result";
import type { RagSentence } from "@/domain/rag";

/** 로그인한 사용자 자신의 오늘 한도 */
export interface RagQuota {
  /** 한 번 쓴다. 남은 횟수가 없으면 allowed=false (늘리고 확인을 한 번에 해서 동시에 불러도 넘지 않는다) */
  use(): Promise<Result<{ allowed: boolean; remaining: number }>>;
  /** 쓰지 않고 남은 횟수만 본다 */
  remaining(): Promise<Result<number>>;
}

export interface RagCacheKey {
  question: string;
  eventId: string | null;
}

/** 같은 질문(공백·대소문자 무시)·같은 사건의 답변 재사용. 실패는 캐시 없음으로 본다 */
export interface RagCache {
  get(key: RagCacheKey): Promise<RagSentence[] | null>;
  /** userId = 물어본 사람. 검수자·관리자의 답변은 저장되지 않는다 (게시 전 근거가 섞일 수 있음) */
  put(key: RagCacheKey, entry: { userId: string; sentences: RagSentence[] }): Promise<void>;
}
