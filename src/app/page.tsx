import { Suspense } from "react";
import { contentReader } from "@/composition";
import { learnerContent, learnerEvents } from "@/composition.server";
import { DailyHomeCard, DailyHomeCardSkeleton } from "@/features/daily/DailyHomeCard";
import { HomeView } from "@/features/home/HomeView";
import { TeamHomeCard, TeamHomeCardSkeleton } from "@/features/team/TeamViews";

/** 오늘의 3분 도전 재료: 저장소 예시 + 게시된 시나리오 (로그인 세션을 읽으므로 Suspense 안에서) */
async function DailySlot() {
  const [events, scenarios] = await Promise.all([learnerContent.listEvents(), learnerContent.listScenarios()]);
  const eventUnits = Object.fromEntries(events.map((e) => [e.id, e.unit]));
  return <DailyHomeCard scenarios={scenarios} eventUnits={eventUnits} />;
}

export default async function HomePage() {
  const [events, scenarios] = await Promise.all([learnerEvents.listEvents(), contentReader.listScenarios()]);
  return (
    <HomeView
      events={events}
      scenarios={scenarios}
      daily={
        <Suspense fallback={<DailyHomeCardSkeleton />}>
          <DailySlot />
        </Suspense>
      }
      team={
        <Suspense fallback={<TeamHomeCardSkeleton />}>
          <TeamHomeCard />
        </Suspense>
      }
    />
  );
}
