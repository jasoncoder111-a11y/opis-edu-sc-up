import { cache, Suspense } from "react";
import { learnerContent, learnerEvents } from "@/composition.server";
import { toPlanScenario } from "@/domain/gamification/daily";
import { preferReviewed, toHomeScenario } from "@/domain/homeScenarios";
import { DailyHomeCard, DailyHomeCardSkeleton } from "@/features/daily/DailyHomeCard";
import { ContinueList, TodaysEventCard, TodaysEventCardSkeleton } from "@/features/home/HomeScenarioCards";
import { HomeView } from "@/features/home/HomeView";
import { TeamHomeCard, TeamHomeCardSkeleton } from "@/features/team/TeamViews";

/** 저장소 예시 + 게시된 시나리오. 로그인 세션을 읽으므로 Suspense 안에서만, 한 요청에 한 번만 읽는다 */
const homeContent = cache(() => Promise.all([learnerContent.listEvents(), learnerContent.listScenarios()]));

/** 오늘의 3분 도전 재료 (홈은 카드 수만 보여 주므로 장면 본문은 보내지 않는다) */
async function DailySlot() {
  const [events, scenarios] = await homeContent();
  const eventUnits = Object.fromEntries(events.map((e) => [e.id, e.unit]));
  return <DailyHomeCard scenarios={scenarios.map(toPlanScenario)} eventUnits={eventUnits} />;
}

/** 오늘의 사건: 시나리오가 있는 사건을 우선 추천한다 (게시한 시나리오가 있으면 예시 대신) */
async function TodaysEventSlot() {
  const [events, all] = await homeContent();
  const scenarios = preferReviewed(all).map(toHomeScenario);
  const withScenario = events.filter((e) => scenarios.some((s) => s.eventId === e.id));
  return <TodaysEventCard pool={withScenario.length > 0 ? withScenario : events} scenarios={scenarios} />;
}

async function ContinueSlot() {
  const [, all] = await homeContent();
  return <ContinueList scenarios={preferReviewed(all).map(toHomeScenario)} />;
}

export default async function HomePage() {
  const events = await learnerEvents.listEvents();
  return (
    <HomeView
      eventCount={events.length}
      todaysEvent={
        <Suspense fallback={<TodaysEventCardSkeleton />}>
          <TodaysEventSlot />
        </Suspense>
      }
      continueList={
        <Suspense fallback={null}>
          <ContinueSlot />
        </Suspense>
      }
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
