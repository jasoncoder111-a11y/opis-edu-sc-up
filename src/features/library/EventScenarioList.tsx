import { learnerContent, provenanceReader } from "@/composition.server";
import type { OpisEvent } from "@/domain/event";
import { preferReviewed } from "@/domain/homeScenarios";
import { isHumanReviewed } from "@/domain/scenario";
import { JOB_MODE_LABEL } from "@/domain/scenarioReview";
import { ButtonLink } from "@/features/ui";
import { LabelWithSource } from "@/features/ui/ProvenanceSheet";

/** 사건 상세의 시뮬레이션 목록: 서버에 사람이 게시한 시나리오 + 같은 직무의 게시본이 없는 저장소 예시. 세션을 읽으므로 Suspense 안에서 쓴다. */
export async function EventScenarioList({ event }: { event: Pick<OpisEvent, "id" | "eventDate" | "files"> }) {
  const scenarios = preferReviewed(await learnerContent.listScenarios({ eventId: event.id }));
  if (scenarios.length === 0) return <p className="text-ink-sub">이 사건의 시뮬레이션은 검수 후 열려요.</p>;
  // ⓘ 출처: 서버에 게시된 시나리오만 (예시는 출처 기록이 없어 지어내지 않는다)
  const provenance = await Promise.all(
    scenarios.map((s) => (!s.isSample && provenanceReader ? provenanceReader.forScenario(s.id) : null)),
  );
  return (
    <ul className="space-y-3">
      {scenarios.map((s, i) => (
        <li key={s.id} className="space-y-2">
          <p className="font-semibold">{s.title}</p>
          <p className="text-caption text-ink-sub">{JOB_MODE_LABEL[s.jobMode]} · 장면 {s.scenes.length}개 · 약 3분</p>
          <LabelWithSource
            reviewed={isHumanReviewed(s)}
            provenance={provenance[i]}
            rubric="scenario"
            event={event}
            qaStatus={s.qaStatus}
            reviewedAt={s.reviewedAt}
          />
          <ButtonLink href={`/sim/${s.id}`}>시작 →</ButtonLink>
        </li>
      ))}
    </ul>
  );
}
