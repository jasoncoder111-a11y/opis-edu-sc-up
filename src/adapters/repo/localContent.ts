/** 로컬 모드 ContentReader: 저장소의 index.csv(생성 JSON)와 예시 시나리오를 읽는다. */
import type { OpisEvent } from "@/domain/event";
import { sortByDateDesc } from "@/domain/event";
import type { Scenario } from "@/domain/scenario";
import type { ContentReader } from "@/ports/contentRepo";

export function createLocalContentReader(events: OpisEvent[], scenarios: Scenario[]): ContentReader {
  const sorted = sortByDateDesc(events.filter((e) => e.status === "published"));
  const published = scenarios.filter((s) => s.status === "published");
  return {
    listEvents: async () => sorted,
    getEvent: async (id) => sorted.find((e) => e.id === id),
    listScenarios: async (f) => published.filter((s) => !f?.eventId || s.eventId === f.eventId),
    getScenario: async (id) => published.find((s) => s.id === id),
  };
}
