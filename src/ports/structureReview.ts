/** 사건 구조화 내용 검수·게시 포트 (T6.3 일부). 스태프(검수자·관리자)만. DB RLS가 한 번 더 막는다. */
import type { EventStructure } from "@/domain/eventStructure";
import type { StructureAction, StructureCounts, StructureEditRow } from "@/domain/structureReview";
import type { ReviewHistoryItem } from "./scenarioReview";

export interface StructureReviewEvent {
  /** 사건 DB id */
  id: string;
  /** 사건 폴더 이름 (학습자 화면 주소에 쓴다) */
  folder: string | null;
  eventDate: string;
  unit: string;
  title: string;
  /** 사건이 게시됐는지. 아니면 구조화 내용을 게시해도 학습자에게 보이지 않는다 (RLS) */
  eventPublished: boolean;
  counts: StructureCounts;
}

export interface StructureReviewDetail {
  event: StructureReviewEvent;
  /** 게시 전(초안·검수 대기) 내용 */
  pending: EventStructure;
  /** 지금 학습자에게 보이는 내용 */
  published: EventStructure;
  /** AI 검수루프 결과가 통과가 아닌 게시 전 행이 있는지 */
  needsAttention: boolean;
  /** 고칠 줄 (게시 전·게시 모두, 검수 화면 우측) */
  rows: StructureEditRow[];
  /** 이 사건 구조화의 게시·내림·고친 기록 (최신순, 최대 50) */
  history: ReviewHistoryItem[];
}

export type StructureWriteResult = { ok: true; changed: number } | { ok: false; reason: "denied" | "failed" };

export interface StructureReviewAdmin {
  /** 구조화 행이 있는 사건 (날짜 최신순). 스태프가 아니거나 로그인 전이면 null */
  list(): Promise<StructureReviewEvent[] | null>;
  /** 없는 사건이면 undefined, 스태프가 아니면 null */
  detail(eventId: string): Promise<StructureReviewDetail | null | undefined>;
  /** 한 사건의 네 표를 한꺼번에 게시하거나 내린다. 모두 바뀌거나 아무것도 바뀌지 않는다 (실패하면 그대로라 다시 실행하면 된다) */
  apply(eventId: string, action: StructureAction): Promise<StructureWriteResult>;
}
