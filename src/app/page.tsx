import { Suspense } from "react";
import { contentReader } from "@/composition";
import { learnerContent, learnerEvents, serverMode } from "@/composition.server";
import { bossPool } from "@/domain/gamification/season";
import { DailyHomeCard, DailyHomeCardSkeleton } from "@/features/daily/DailyHomeCard";
import { SeasonBar, SeasonBarSkeleton } from "@/features/gamification/SeasonBar";
import { HomeView } from "@/features/home/HomeView";
import { TeamHomeCard, TeamHomeCardSkeleton } from "@/features/team/TeamViews";

/** 오늘의 3분 도전 재료: 저장소 예시 + 게시된 시나리오 (로그인 세션을 읽으므로 Suspense 안에서) */
async function DailySlot() {
  const [events, scenarios] = await Promise.all([learnerContent.listEvents(), learnerContent.listScenarios()]);
  const eventUnits = Object.fromEntries(events.map((e) => [e.id, e.unit]));
  return <DailyHomeCard scenarios={scenarios} eventUnits={eventUnits} />;
}

/** 시즌 진행바·이번 주 보스 재료: 학습자가 풀 수 있는 시나리오, 보스는 게시 시나리오만(로컬 모드는 예시) */
async function SeasonSlot() {
  const scenarios = await learnerContent.listScenarios();
  return <SeasonBar scenarios={scenarios} bossPool={bossPool(scenarios, serverMode)} />;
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
      season={
        <Suspense fallback={<SeasonBarSkeleton />}>
          <SeasonSlot />
        </Suspense>
      }
    />
  );
}
