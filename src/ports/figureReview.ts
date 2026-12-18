/** 관리자 그림 검수·게시 포트 (T6.3 일부). 실제 권한 검사는 DB(RLS: 스태프만 초안 읽기·상태 변경)가 한 번 더 한다. */
import type { FigureReviewFilter, FigureStatus, FigureStatusCounts } from "@/domain/figureReview";

export interface FigureReviewEvent {
  id: string;
  eventDate: string;
  unit: string;
  title: string;
  /** 사건이 게시됐는지. 아니면 그림을 게시해도 학습자에게 보이지 않는다 (RLS) */
  eventPublished: boolean;
  /** 이 사건의 그림 수 (이미지가 있는 것만) */
  figureCount: number;
}

export interface FigureReviewItem {
  id: string;
  eventId: string;
  page: number | null;
  figureNo: string | null;
  caption: string | null;
  /** AI 캡션 초안 (T2.10). 없으면 null */
  aiCaption: string | null;
  /** AI 대체 텍스트 초안 (figures.ai_description). 없으면 null */
  aiAlt: string | null;
  status: FigureStatus;
  /** 검수 통과(qa_status=passed)했는지. 게시 + 검수 통과여야 학습자 화면에 "미검수" 표시가 없다 */
  qaPassed: boolean;
  rotation: 0 | 90 | 180 | 270;
  /** 서명 URL (1시간). 서명하지 못했으면 null */
  url: string | null;
}

export interface FigureReviewData {
  /** 그림이 있는 사건 (날짜 최신순) */
  events: FigureReviewEvent[];
  /** 선택한 사건 기준 상태별 개수 (상태 필터와 무관) */
  counts: FigureStatusCounts;
  /** 선택한 사건 기준, 게시됐지만 검수(qa_status=passed) 전인 그림 수 */
  unreviewedPublished: number;
  /** 필터 결과 전체 개수 */
  total: number;
  /** 실제로 보여 주는 쪽 (범위 밖 요청은 맞춘 값) */
  page: number;
  items: FigureReviewItem[];
}

/** 쓰기 결과. changed: 바뀐 그림 수. denied: 관리자 아님·로그인 전, failed: 그 밖의 실패 */
export type FigureReviewWriteResult = { ok: true; changed: number } | { ok: false; reason: "denied" | "failed" };

export interface FigureReviewAdmin {
  /** 관리자가 아니거나 로그인 전이면 null */
  load(filter: FigureReviewFilter): Promise<FigureReviewData | null>;
  /** 게시하면 검수 통과(qa_status=passed)도 함께 기록한다. 초안·보류는 qa_status를 그대로 둔다 */
  setStatus(figureId: string, status: FigureStatus): Promise<FigureReviewWriteResult>;
  /** 한 사건의 게시 전·검수 전 그림을 모두 게시하고 검수 통과로 기록한다 */
  publishEvent(eventId: string): Promise<FigureReviewWriteResult>;
}
