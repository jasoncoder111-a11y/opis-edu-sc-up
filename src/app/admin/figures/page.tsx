import Link from "next/link";
import { Suspense } from "react";
import { FigureReviewView } from "@/features/admin/FigureReviewView";
import { Card, PageTitle } from "@/features/ui";

export const metadata = { title: "그림 검수 · OPIS-EDU" };

export default function FiguresReviewPage({ searchParams }: PageProps<"/admin/figures">) {
  return (
    <div className="space-y-4">
      <Link href="/me" className="text-caption text-ink-sub">
        ← 나
      </Link>
      <PageTitle sub="보고서 그림을 확인하고 학습자에게 게시해요">그림 검수</PageTitle>
      <Suspense
        fallback={
          <Card>
            <p className="text-ink-sub">불러오는 중…</p>
          </Card>
        }
      >
        <FigureReviewView searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
