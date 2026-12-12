import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { contentReader } from "@/composition";
import { EventFigures } from "@/features/figures/EventFigures";
import { ButtonLink, Card, EventChips, SampleLabel, formatDate } from "@/features/ui";

const REPO_BLOB = "https://github.com/jasoncoder111-a11y/opis-edu-sc-up/blob/main/data/reports";

export async function generateStaticParams() {
  const events = await contentReader.listEvents();
  return events.map((e) => ({ id: e.id }));
}

export default async function EventDetailPage({ params }: PageProps<"/events/[id]">) {
  const { id } = await params;
  const event = await contentReader.getEvent(decodeURIComponent(id));
  if (!event) notFound();
  const scenarios = await contentReader.listScenarios({ eventId: event.id });
  const year = event.eventDate.slice(0, 4);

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

      <Card>
        <h2 className="mb-2 font-semibold">시뮬레이션</h2>
        {scenarios.length === 0 ? (
          <p className="text-ink-sub">이 사건의 시뮬레이션은 검수 후 열려요.</p>
        ) : (
          <ul className="space-y-3">
            {scenarios.map((s) => (
              <li key={s.id} className="space-y-2">
                <p className="font-semibold">{s.title}</p>
                <p className="text-caption text-ink-sub">장면 {s.scenes.length}개 · 약 3분</p>
                {s.isSample && <SampleLabel />}
                <ButtonLink href={`/sim/${s.id}`}>시작 →</ButtonLink>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card>
        <h2 className="mb-2 font-semibold">보고서 그림</h2>
        <Suspense fallback={<p className="text-ink-sub">그림을 불러오는 중…</p>}>
          <EventFigures opisEventSeqn={event.opisEventSeqn} eventId={event.id} />
        </Suspense>
      </Card>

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
                href={`${REPO_BLOB}/${year}/${encodeURIComponent(event.id)}/${encodeURIComponent(f)}`}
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
    </div>
  );
}
