/**
 * 저장소 콘텐츠(사건·예시 시나리오) + 서버에 게시된 시나리오를 합친 ContentReader.
 * 서버를 읽을 수 없으면(로그인 전, 연결 실패) 저장소 예시만 보여준다 (로컬·E2E 모드와 같은 결과).
 */
import type { ContentReader, PublishedScenarioSource } from "@/ports/contentRepo";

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
