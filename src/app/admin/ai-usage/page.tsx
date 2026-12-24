import { Suspense } from "react";
import { AiUsageView } from "@/features/admin/AiUsageView";
import { Card, PageTitle } from "@/features/ui";

export const metadata = { title: "AI 사용량" };

export default function AiUsagePage() {
  return (
    <div className="space-y-4">
      <PageTitle sub="AI 호출 기록·하루 한도 사용·답변 캐시를 최근 7일 모아서 봐요">AI 사용량</PageTitle>
      <Suspense
        fallback={
          <Card>
            <p className="text-ink-sub">불러오는 중…</p>
          </Card>
        }
      >
        <AiUsageView />
      </Suspense>
    </div>
  );
}
