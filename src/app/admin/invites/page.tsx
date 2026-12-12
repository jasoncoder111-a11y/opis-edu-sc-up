import Link from "next/link";
import { Suspense } from "react";
import { InviteAdminView } from "@/features/admin/InviteAdminView";
import { Card, PageTitle } from "@/features/ui";

export const metadata = { title: "초대 관리 · OPIS-EDU" };

export default function InvitesPage() {
  return (
    <div className="space-y-4">
      <Link href="/me" className="text-caption text-ink-sub">
        ← 나
      </Link>
      <PageTitle sub="초대받은 메일과 허용 도메인 메일만 새 계정을 만들 수 있어요">초대 관리</PageTitle>
      <Suspense
        fallback={
          <Card>
            <p className="text-ink-sub">불러오는 중…</p>
          </Card>
        }
      >
        <InviteAdminView />
      </Suspense>
    </div>
  );
}
