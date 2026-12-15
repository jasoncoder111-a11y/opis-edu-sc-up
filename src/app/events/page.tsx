import { learnerEvents } from "@/composition.server";
import { EventLibrary } from "@/features/library/EventLibrary";
import { PageTitle } from "@/features/ui";

export const metadata = { title: "사건 · OPIS-EDU" };

export default async function EventsPage() {
  const events = await learnerEvents.listEvents();
  return (
    <>
      <PageTitle sub="KINS OPIS 공개 조사보고서 기반">사건</PageTitle>
      <EventLibrary events={events} />
    </>
  );
}
