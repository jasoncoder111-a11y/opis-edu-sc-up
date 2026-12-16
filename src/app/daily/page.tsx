import { Suspense } from "react";
import { learnerContent } from "@/composition.server";
import { DailyChallenge } from "@/features/daily/DailyChallenge";
import { Card } from "@/features/ui";
import { socialMetadata } from "@/features/brand/site";

export const metadata = socialMetadata("오늘의 3분 도전", "하루 3분, 실제 사건의 한 장면에서 판단해 보세요");

/** 게시된 시나리오까지 재료로 쓴다 (로그인 세션을 읽으므로 Suspense 안에서) */
async function Daily() {
  const [events, scenarios] = await Promise.all([learnerContent.listEvents(), learnerContent.listScenarios()]);
  const eventTitles = Object.fromEntries(events.map((e) => [e.id, e.title]));
  const eventUnits = Object.fromEntries(events.map((e) => [e.id, e.unit]));
  return <DailyChallenge scenarios={scenarios} eventTitles={eventTitles} eventUnits={eventUnits} />;
}

export default function DailyPage() {
  return (
    <Suspense
      fallback={
        <Card>
          <p className="text-ink-sub">오늘의 카드를 준비하는 중…</p>
        </Card>
      }
    >
      <Daily />
    </Suspense>
  );
}
