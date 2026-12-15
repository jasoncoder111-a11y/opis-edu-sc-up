import { Suspense } from "react";
import { EventAdminView } from "@/features/admin/EventAdminView";
import { Card, PageTitle } from "@/features/ui";

export const metadata = { title: "사건 관리 · OPIS-EDU" };

/** 목록(?status=&grade=) / 상세(?id=). 상세를 동적 경로 대신 쿼리로 두어 정적 셸을 유지한다 (cacheComponents) */
export default function EventAdminPage({ searchParams }: PageProps<"/admin/events">) {
  return (
    <div className="space-y-4">
      <PageTitle sub="사건의 안전문화 결여 상향 여부·원인유형 태그를 보정하고 게시 상태를 바꿔요">사건 관리</PageTitle>
      <Suspense
        fallback={
          <Card>
            <p className="text-ink-sub">불러오는 중…</p>
          </Card>
        }
      >
        <EventAdminView searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
