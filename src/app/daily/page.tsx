import { Suspense } from "react";
import { learnerContent } from "@/composition.server";
import { DailyChallenge } from "@/features/daily/DailyChallenge";
import { Card } from "@/features/ui";

export const metadata = { title: "오늘의 3분 도전 · OPIS-EDU" };

/** 게시된 시나리오까지 재료로 쓴다 (로그인 세션을 읽으므로 Suspense 안에서) */
async function Daily() {
  const [events, scenarios] = await Promise.all([learnerContent.listEvents(), learnerContent.listScenarios()]);
  const eventTitles = Object.fromEntries(events.map((e) => [e.id, e.title]));
  return <DailyChallenge scenarios={scenarios} eventTitles={eventTitles} />;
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
