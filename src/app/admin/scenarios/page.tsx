import Link from "next/link";
import { Suspense } from "react";
import { ScenarioReviewView } from "@/features/admin/ScenarioReviewViews";
import { Card, PageTitle } from "@/features/ui";

export const metadata = { title: "시나리오 검수 · OPIS-EDU" };

/** 목록(?status=) / 상세(?id=). 상세를 동적 경로 대신 쿼리로 두어 정적 셸을 유지한다 (cacheComponents) */
export default function ScenarioReviewPage({ searchParams }: PageProps<"/admin/scenarios">) {
  return (
    <div className="space-y-4">
      <Link href="/me" className="text-caption text-ink-sub">
        ← 나
      </Link>
      <PageTitle sub="AI가 만든 시나리오 초안을 확인하고 게시하거나 반려해요">시나리오 검수</PageTitle>
      <Suspense
        fallback={
          <Card>
            <p className="text-ink-sub">불러오는 중…</p>
          </Card>
        }
      >
        <ScenarioReviewView searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
