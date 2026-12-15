import { Suspense } from "react";
import { UserRoleView } from "@/features/admin/UserRoleView";
import { Card, PageTitle } from "@/features/ui";

export const metadata = { title: "사용자 역할 · OPIS-EDU" };

export default function UsersPage() {
  return (
    <div className="space-y-4">
      <PageTitle sub="가입한 사용자의 역할(학습자·검수자·관리자)을 바꿔요">사용자 역할</PageTitle>
      <Suspense
        fallback={
          <Card>
            <p className="text-ink-sub">불러오는 중…</p>
          </Card>
        }
      >
        <UserRoleView />
      </Suspense>
    </div>
  );
}
