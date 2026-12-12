import { contentReader } from "@/composition";
import { CollectionView } from "@/features/collection/CollectionView";
import { PageTitle } from "@/features/ui";

export const metadata = { title: "도감 · OPIS-EDU" };

export default async function CollectionPage() {
  const events = await contentReader.listEvents();
  return (
    <>
      <PageTitle>사건 도감</PageTitle>
      <CollectionView events={events} />
    </>
  );
}
