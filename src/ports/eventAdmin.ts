/**
 * 관리자 사건 관리 포트 (T6.2, F-ADM-06): 사건 목록, 안전문화 결여 상향 여부·원인유형 태그(원인·교훈) 보정, 상태 변경.
 * 실제 권한 검사는 DB(RLS events_staff_write·causes_staff_write)가 한 번 더 한다.
 */
import type { ContentStatus } from "@/domain/event";
import type { EventAdminFilter } from "@/domain/eventAdmin";
import type { CauseAnalyst, CauseLevel } from "@/domain/eventStructure";
import type { CauseTag } from "@/domain/scenario";

export interface AdminEventItem {
  id: string;
  /** data/reports 폴더명 (YYYY-MM-DD_호기). 없으면 null */
  folder: string | null;
  eventDate: string;
  unit: string;
  title: string;
  inesGrade: number;
  safetyCultureUpgrade: boolean;
  status: ContentStatus;
}

export interface AdminEventCause {
  id: string;
  level: CauseLevel;
  analyst: CauseAnalyst;
  description: string;
  /** 정해진 원인유형 태그(CAUSE_TAGS)만 */
  tags: CauseTag[];
  /** 원인 행 자체의 게시 상태 (사건 분석 검수에서 바꾼다) */
  published: boolean;
}

export interface AdminEventLesson {
  id: string;
  text: string;
  /** 정해진 원인유형 태그(CAUSE_TAGS)만 */
  tags: CauseTag[];
  /** 교훈 행 자체의 게시 상태 (사건 분석 검수에서 바꾼다) */
  published: boolean;
}

export interface AdminEventDetail extends AdminEventItem {
  causes: AdminEventCause[];
  lessons: AdminEventLesson[];
}

/** denied: 관리자 아님·로그인 전, notFound: 없는 행이거나 그새 상태가 바뀜, failed: 그 밖 */
export type EventAdminWriteResult = { ok: true } | { ok: false; reason: "denied" | "notFound" | "failed" };

export interface EventAdmin {
  /** 날짜 최신순. 관리자가 아니거나 로그인 전이면 null */
  list(filter: Pick<EventAdminFilter, "status" | "grade">): Promise<AdminEventItem[] | null>;
  /** 관리자가 아니면 null, 없는 사건이면 undefined */
  detail(eventId: string): Promise<AdminEventDetail | null | undefined>;
  setSafetyCulture(eventId: string, value: boolean): Promise<EventAdminWriteResult>;
  /** from: 확인 단계에서 본 상태. 그새 바뀌었으면 notFound */
  setStatus(eventId: string, from: ContentStatus, to: ContentStatus): Promise<EventAdminWriteResult>;
  setCauseTags(causeId: string, tags: CauseTag[]): Promise<EventAdminWriteResult>;
  setLessonTags(lessonId: string, tags: CauseTag[]): Promise<EventAdminWriteResult>;
}
