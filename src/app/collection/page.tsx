import { contentReader } from "@/composition";
import { toTaggedScenarios } from "@/domain/gamification/badges";
import { CollectionView } from "@/features/collection/CollectionView";
import { PageTitle } from "@/features/ui";

export const metadata = { title: "도감 · OPIS-EDU" };

export default async function CollectionPage() {
  const [events, scenarios] = await Promise.all([contentReader.listEvents(), contentReader.listScenarios()]);
  return (
    <>
      <PageTitle>사건 도감</PageTitle>
      <CollectionView events={events} scenarios={toTaggedScenarios(scenarios)} />
    </>
  );
}
