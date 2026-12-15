import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { contentReader } from "@/composition";
import { learnerEvents } from "@/composition.server";
import { EventFigures } from "@/features/figures/EventFigures";
import { EventScenarioList } from "@/features/library/EventScenarioList";
import { EventDetailTabs } from "@/features/library/EventStructureView";
import { RagSheet } from "@/features/rag/RagSheet";
import { ragEventFiles } from "@/features/rag/ragView";
import { reportFileUrl } from "@/domain/event";
import { Card, EventChips, formatDate } from "@/features/ui";

export async function generateStaticParams() {
  const events = await contentReader.listEvents();
  return events.map((e) => ({ id: e.id }));
}

export default async function EventDetailPage({ params }: PageProps<"/events/[id]">) {
  const { id } = await params;
  const event = await learnerEvents.getEvent(decodeURIComponent(id));
  if (!event) notFound();
  const events = ragEventFiles(await contentReader.listEvents());

  return (
    <div className="space-y-5">
      <Link href="/events" className="text-caption text-ink-sub">
        ← 사건 목록
      </Link>
      <header>
        <p className="text-caption text-ink-sub">
          {formatDate(event.eventDate)} {event.eventTime ?? ""} · {event.unit}
        </p>
        <h1 className="mt-1 text-title">{event.title}</h1>
        <div className="mt-2">
          <EventChips event={event} />
        </div>
      </header>

      {/* F-RAG-01: 사건 상세에서 AI 조사관에게 묻기 (05_UXUI 5.8) */}
      <RagSheet eventId={event.id} events={events} loginNext={`/events/${encodeURIComponent(event.id)}`} />

      <Card>
        <h2 className="mb-2 font-semibold">시뮬레이션</h2>
        <Suspense fallback={<p className="text-ink-sub">시뮬레이션을 불러오는 중…</p>}>
          <EventScenarioList event={event} />
        </Suspense>
      </Card>

      <Suspense
        fallback={
          <Card>
            <p className="text-ink-sub">사건 분석을 불러오는 중…</p>
          </Card>
        }
      >
        <EventDetailTabs
          event={event}
          figures={
            <Card>
              <h2 className="mb-2 font-semibold">보고서 그림</h2>
              <Suspense fallback={<p className="text-ink-sub">그림을 불러오는 중…</p>}>
                <EventFigures opisEventSeqn={event.opisEventSeqn} eventId={event.id} />
              </Suspense>
            </Card>
          }
          original={
            <Card>
              <h2 className="mb-2 font-semibold">원문</h2>
              <dl className="mb-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-caption">
                <dt className="text-ink-sub">안건번호</dt>
                <dd>{event.agendaNo}</dd>
                <dt className="text-ink-sub">OPIS 번호</dt>
                <dd>{event.opisEventSeqn}</dd>
              </dl>
              <ul className="space-y-2">
                {event.files.map((f) => (
                  <li key={f}>
                    <a
                      href={reportFileUrl(event, f)}
                      target="_blank"
                      rel="noreferrer"
                      className="text-primary underline-offset-2 hover:underline"
                    >
                      📄 {f.includes("조사보고서") ? "사건조사보고서" : "등급평가"} (PDF)
                    </a>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-caption text-ink-sub">출처: KINS 원전안전운영정보시스템(OPIS) 공개 자료</p>
            </Card>
          }
        />
      </Suspense>
    </div>
  );
}
