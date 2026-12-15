/** 학습자용 콘텐츠 읽기 포트 (ISP: ContentReader). 로컬 모드 / Supabase 구현을 교체한다. */
import type { EventCorrection, OpisEvent } from "@/domain/event";
import type { Scenario } from "@/domain/scenario";

export interface ContentReader {
  listEvents(): Promise<OpisEvent[]>;
  getEvent(id: string): Promise<OpisEvent | undefined>;
  listScenarios(filter?: { eventId?: string }): Promise<Scenario[]>;
  getScenario(id: string): Promise<Scenario | undefined>;
}

/** 서버(Supabase)에 사람이 검수해 게시한 시나리오 (RLS로 게시본만 보인다). 로그인 전·연결 실패면 null */
export interface PublishedScenarioSource {
  listPublished(filter?: { eventId?: string }): Promise<Scenario[] | null>;
  /** 없으면 undefined, 읽을 수 없으면(로그인 전 등) null */
  getPublished(id: string): Promise<Scenario | null | undefined>;
}

/** 서버(Supabase) events 표의 관리자 보정 값 (게시된 사건만, T6.2). 읽을 수 없으면 null */
export interface EventCorrectionSource {
  listPublishedCorrections(): Promise<EventCorrection[] | null>;
}
