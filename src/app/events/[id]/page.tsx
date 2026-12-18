import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { contentReader } from "@/composition";
import { learnerEvents } from "@/composition.server";
import { EventFigures } from "@/features/figures/EventFigures";
import { EventScenarioList } from "@/features/library/EventScenarioList";
import { EventDetailTabs } from "@/features/library/EventStructureView";
import { MyPlantBadge } from "@/features/library/MyPlantBadge";
import { UnitInfoCard } from "@/features/library/UnitInfoCard";
import { SessionMarker } from "@/features/pwa/SessionMarker";
import { RagSheet } from "@/features/rag/RagSheet";
import { ragEventFiles } from "@/features/rag/ragView";
import { REPORT_DOC_TITLE, reportDocumentOf, reportViewerHref } from "@/domain/event";
import { Card, EventChips, formatDate } from "@/features/ui";
import { DISCLAIMER, socialMetadata } from "@/features/brand/site";

export async function generateStaticParams() {
  const events = await contentReader.listEvents();
  return events.map((e) => ({ id: e.id }));
}

/** 공유 미리보기: OPIS 공개 사실(날짜·호기·등급·제목)만. 결과·교훈 요약은 넣지 않는다 (12_브랜딩_로고_OG계획 5절) */
export async function generateMetadata({ params }: PageProps<"/events/[id]">) {
  const { id } = await params;
  const event = await contentReader.getEvent(decodeURIComponent(id));
  if (!event) return {};
  const facts = [formatDate(event.eventDate), event.unit, `INES ${event.inesGrade}등급`];
  if (event.failureCause) facts.push(event.failureCause); // 칩과 같은 순서: 등급 · 고장원인 · 안전문화 결여
  if (event.safetyCultureUpgrade) facts.push("안전문화 결여 상향");
  return socialMetadata(event.title, `${facts.join(" · ")} — ${DISCLAIMER}`, { ownImage: true });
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
        <div className="mt-2 flex flex-wrap gap-1.5">
          <EventChips event={event} />
          <MyPlantBadge unit={event.unit} />
        </div>
      </header>

      {/* T3.19: 머리말 아래 "이 호기 정보" 접힘 카드 (호기 고정 정보만) */}
      <UnitInfoCard event={event} />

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
                {/* 앱 안 보고서 보기로 연다 (안드로이드 크롬은 PDF를 페이지 안에서 못 보여 줘서 pdf.js로 그린다) */}
                {event.files.map((f) => {
                  const doc = reportDocumentOf(f);
                  return (
                    <li key={f}>
                      <Link
                        href={reportViewerHref(event, doc)}
                        prefetch={false}
                        className="text-primary underline-offset-2 hover:underline"
                      >
                        📄 {REPORT_DOC_TITLE[doc]} (PDF)
                      </Link>
                    </li>
                  );
                })}
              </ul>
              <p className="mt-3 text-caption text-ink-sub">출처: KINS 원전안전운영정보시스템(OPIS) 공개 자료</p>
            </Card>
          }
        />
      </Suspense>
      {/* 오프라인 저장(T3.12) 세션 표시: 서비스 워커가 로그인 세션이 있는 화면만 저장한다 */}
      <Suspense fallback={null}>
        <SessionMarker />
      </Suspense>
    </div>
  );
}
