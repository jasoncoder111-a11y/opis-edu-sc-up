import Link from "next/link";
import { Suspense } from "react";
import { StructureReviewView } from "@/features/admin/StructureReviewView";
import { Card, PageTitle } from "@/features/ui";

export const metadata = { title: "사건 분석 검수 · OPIS-EDU" };

/** 목록 / 상세(?event=). 상세를 동적 경로 대신 쿼리로 두어 정적 셸을 유지한다 (시나리오 검수와 같다) */
export default function StructureReviewPage({ searchParams }: PageProps<"/admin/structure">) {
  return (
    <div className="space-y-4">
      <Link href="/me" className="text-caption text-ink-sub">
        ← 나
      </Link>
      <PageTitle sub="AI가 보고서에서 뽑은 타임라인·원인·조치·교훈을 확인하고 게시해요">사건 분석 검수</PageTitle>
      <Suspense
        fallback={
          <Card>
            <p className="text-ink-sub">불러오는 중…</p>
          </Card>
        }
      >
        <StructureReviewView searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
