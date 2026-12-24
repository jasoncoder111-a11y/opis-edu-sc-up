import { Suspense } from "react";
import { learnerContent, learnerEvents } from "@/composition.server";
import { eventJobsOf, type OpisEvent } from "@/domain/event";
import { EventLibrary } from "@/features/library/EventLibrary";
import { PageTitle } from "@/features/ui";
import { socialMetadata } from "@/features/brand/site";

export const metadata = socialMetadata("사건", "KINS OPIS에 공개된 원전 사건 보고서를 등급·안전문화 결여 상향·호기로 찾아보세요");

/** "내 직무" 칩 재료: 학습자에게 보이는 시나리오(저장소 예시 + 게시본)의 사건별 직무. 로그인 세션을 읽으므로 Suspense 안에서 */
async function LibraryWithJobs({ events }: { events: OpisEvent[] }) {
  const jobs = eventJobsOf(await learnerContent.listScenarios());
  return <EventLibrary events={events} jobs={jobs} />;
}

export default async function EventsPage() {
  const events = await learnerEvents.listEvents();
  return (
    <>
      <PageTitle sub="KINS OPIS 공개 조사보고서 기반">사건</PageTitle>
      <Suspense fallback={<EventLibrary events={events} />}>
        <LibraryWithJobs events={events} />
      </Suspense>
    </>
  );
}
