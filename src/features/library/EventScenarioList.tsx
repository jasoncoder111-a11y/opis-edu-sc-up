import { learnerContent } from "@/composition.server";
import { isHumanReviewed } from "@/domain/scenario";
import { ButtonLink, ContentLabel } from "@/features/ui";

/** 사건 상세의 시뮬레이션 목록: 저장소 예시 + 서버에 사람이 게시한 시나리오. 세션을 읽으므로 Suspense 안에서 쓴다. */
export async function EventScenarioList({ eventId }: { eventId: string }) {
  const scenarios = await learnerContent.listScenarios({ eventId });
  if (scenarios.length === 0) return <p className="text-ink-sub">이 사건의 시뮬레이션은 검수 후 열려요.</p>;
  return (
    <ul className="space-y-3">
      {scenarios.map((s) => (
        <li key={s.id} className="space-y-2">
          <p className="font-semibold">{s.title}</p>
          <p className="text-caption text-ink-sub">장면 {s.scenes.length}개 · 약 3분</p>
          <ContentLabel reviewed={isHumanReviewed(s)} />
          <ButtonLink href={`/sim/${s.id}`}>시작 →</ButtonLink>
        </li>
      ))}
    </ul>
  );
}
