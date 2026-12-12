import { Suspense } from "react";
import { contentReader } from "@/composition";
import { toTaggedScenarios } from "@/domain/gamification/badges";
import { AccountCard } from "@/features/auth/AccountCard";
import { MeView } from "@/features/me/MeView";
import { PageTitle } from "@/features/ui";

export const metadata = { title: "나 · OPIS-EDU" };

export default async function MePage() {
  const scenarios = toTaggedScenarios(await contentReader.listScenarios());
  return (
    <>
      <PageTitle>나</PageTitle>
      <MeView scenarios={scenarios} />
      <div className="mt-5">
        <Suspense fallback={null}>
          <AccountCard />
        </Suspense>
      </div>
    </>
  );
}
