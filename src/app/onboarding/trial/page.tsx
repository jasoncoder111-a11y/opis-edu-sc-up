import { Suspense } from "react";
import { learnerContent } from "@/composition.server";
import { isHumanReviewed } from "@/domain/scenario";
import { TrialStep } from "@/features/guide/TrialStep";
import { Card } from "@/features/ui";

export const metadata = { title: "3분 체험 · OPIS-EDU" };

/** 체험 후보: 저장소 예시 + 사람이 게시한 시나리오 (로그인 세션으로 읽으므로 Suspense 안에서) */
async function Trial() {
  const scenarios = await learnerContent.listScenarios();
  return (
    <TrialStep
      options={scenarios.map((s) => ({
        id: s.id,
        jobMode: s.jobMode,
        title: s.title,
        sceneCount: s.scenes.length,
        reviewed: isHumanReviewed(s),
      }))}
    />
  );
}

export default function TrialPage() {
  return (
    <Suspense
      fallback={
        <Card>
          <p role="status" className="text-ink-sub">
            체험 시나리오를 준비하는 중…
          </p>
        </Card>
      }
    >
      <Trial />
    </Suspense>
  );
}
