import { learnerEvents } from "@/composition.server";
import { EventLibrary } from "@/features/library/EventLibrary";
import { PageTitle } from "@/features/ui";
import { socialMetadata } from "@/features/brand/site";

export const metadata = socialMetadata("사건", "KINS OPIS에 공개된 원전 사건 보고서를 등급·안전문화 결여 상향·호기로 찾아보세요");

export default async function EventsPage() {
  const events = await learnerEvents.listEvents();
  return (
    <>
      <PageTitle sub="KINS OPIS 공개 조사보고서 기반">사건</PageTitle>
      <EventLibrary events={events} />
    </>
  );
}
