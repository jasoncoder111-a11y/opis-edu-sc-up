/** 학습자용 콘텐츠 읽기 포트 (ISP: ContentReader). 로컬 모드 / Supabase 구현을 교체한다. */
import type { OpisEvent } from "@/domain/event";
import type { Scenario } from "@/domain/scenario";

export interface ContentReader {
  listEvents(): Promise<OpisEvent[]>;
  getEvent(id: string): Promise<OpisEvent | undefined>;
  listScenarios(filter?: { eventId?: string }): Promise<Scenario[]>;
  getScenario(id: string): Promise<Scenario | undefined>;
}
