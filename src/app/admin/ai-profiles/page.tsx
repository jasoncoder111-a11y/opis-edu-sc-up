import { Suspense } from "react";
import { AiProfileView } from "@/features/admin/AiProfileView";
import { Card, PageTitle } from "@/features/ui";

export const metadata = { title: "AI 프로필 · OPIS-EDU" };

export default function AiProfilesPage() {
  return (
    <div className="space-y-4">
      <PageTitle sub="AI 제공자·모델·키·용도를 묶어 등록하고 연결을 확인해요">AI 프로필</PageTitle>
      <Suspense
        fallback={
          <Card>
            <p className="text-ink-sub">불러오는 중…</p>
          </Card>
        }
      >
        <AiProfileView />
      </Suspense>
    </div>
  );
}
