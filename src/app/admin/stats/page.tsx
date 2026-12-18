import { Suspense } from "react";
import { LearningStatsView } from "@/features/admin/LearningStatsView";
import { Card, PageTitle } from "@/features/ui";

export const metadata = { title: "학습 통계" };

export default function StatsPage() {
  return (
    <div className="space-y-4">
      <PageTitle sub="게시된 시나리오의 완료율·장면 정답률·신고 현황이에요 (집계만, 읽기 전용)">학습 통계</PageTitle>
      <Suspense
        fallback={
          <Card>
            <p className="text-ink-sub">불러오는 중…</p>
          </Card>
        }
      >
        <LearningStatsView />
      </Suspense>
    </div>
  );
}
