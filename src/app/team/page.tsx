import { Suspense } from "react";
import { TeamPanel } from "@/features/team/TeamViews";
import { Card, PageTitle } from "@/features/ui";
import { socialMetadata } from "@/features/brand/site";

export const metadata = socialMetadata("팀 목표", "함께 채우는 이번 주 학습 목표");

/** 팀 목표·팀 리그 (T5.6): 협력형 주간 팀 목표 + 본인이 켠 사람만 이름이 보이는 팀원 목록 */
export default function TeamPage() {
  return (
    <div className="space-y-4">
      <PageTitle sub="함께 채우는 이번 주 학습">팀 목표</PageTitle>
      <Suspense
        fallback={
          <Card>
            <p className="text-ink-sub">불러오는 중…</p>
          </Card>
        }
      >
        <TeamPanel />
      </Suspense>
    </div>
  );
}
