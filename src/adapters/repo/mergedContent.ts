/**
 * 저장소 콘텐츠(사건·예시 시나리오) + 서버에 게시된 시나리오를 합친 ContentReader.
 * 서버를 읽을 수 없으면(로그인 전, 연결 실패) 저장소 예시만 보여준다 (로컬·E2E 모드와 같은 결과).
 */
import { applyEventCorrections } from "@/domain/event";
import type { ContentReader, EventCorrectionSource, PublishedScenarioSource } from "@/ports/contentRepo";

export function withPublishedScenarios(base: ContentReader, remote: PublishedScenarioSource): ContentReader {
  async function knownEventIds(): Promise<Set<string>> {
    return new Set((await base.listEvents()).map((e) => e.id));
  }
  return {
    listEvents: () => base.listEvents(),
    getEvent: (id) => base.getEvent(id),
    async listScenarios(filter) {
      const [local, published, events] = await Promise.all([
        base.listScenarios(filter),
        remote.listPublished(filter).catch(() => null),
        knownEventIds(),
      ]);
      if (!published) return local;
      const ids = new Set(local.map((s) => s.id));
      // 앱이 아는 사건(게시된 사건)에 연결된 시나리오만 (사건 화면 없이 시나리오만 열리지 않게)
      return [...local, ...published.filter((s) => !ids.has(s.id) && events.has(s.eventId))];
    },
    async getScenario(id) {
      const local = await base.getScenario(id);
      if (local) return local;
      const published = await remote.getPublished(id).catch(() => null);
      return published && (await knownEventIds()).has(published.eventId) ? published : undefined;
    },
  };
}

/**
 * 저장소 사건(index.csv) + 서버의 관리자 보정 값(안전문화 결여 상향 여부, T6.2).
 * 사건 목록 자체는 저장소 그대로라 학습자에게 보이는 사건은 달라지지 않는다. 서버를 읽을 수 없으면 저장소 값.
 */
export function withEventCorrections(base: ContentReader, remote: EventCorrectionSource): ContentReader {
  async function corrected() {
    const [events, corrections] = await Promise.all([
      base.listEvents(),
      remote.listPublishedCorrections().catch(() => null),
    ]);
    return corrections ? applyEventCorrections(events, corrections) : events;
  }
  return {
    listEvents: corrected,
    async getEvent(id) {
      if (!(await base.getEvent(id))) return undefined;
      return (await corrected()).find((e) => e.id === id);
    },
    listScenarios: (filter) => base.listScenarios(filter),
    getScenario: (id) => base.getScenario(id),
  };
}
