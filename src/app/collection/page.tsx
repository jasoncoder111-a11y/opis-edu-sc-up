import { contentReader } from "@/composition";
import { learnerEvents } from "@/composition.server";
import { toTaggedScenarios } from "@/domain/gamification/badges";
import { CollectionView } from "@/features/collection/CollectionView";
import { ButtonLink, Card, PageTitle } from "@/features/ui";
import { socialMetadata } from "@/features/brand/site";

export const metadata = socialMetadata("도감", "학습한 사건 카드와 배지를 모아 보세요");

export default async function CollectionPage() {
  const [events, scenarios] = await Promise.all([learnerEvents.listEvents(), contentReader.listScenarios()]);
  return (
    <>
      <PageTitle>사건 도감</PageTitle>
      <CollectionView events={events} scenarios={toTaggedScenarios(scenarios)} />
      {/* 팀 리그 (05_UXUI: 도감 탭 하단, 팀 단위) — 자세한 화면은 /team */}
      <Card className="mt-5 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold">팀 목표</p>
          <p className="text-caption text-ink-sub">팀원과 함께 채우는 이번 주 학습</p>
        </div>
        <ButtonLink href="/team" variant="ghost">
          팀 보기
        </ButtonLink>
      </Card>
    </>
  );
}
