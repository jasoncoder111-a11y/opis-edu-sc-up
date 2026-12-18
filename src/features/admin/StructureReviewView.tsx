import Link from "next/link";
import { structureReview } from "@/composition.server";
import { isEmptyStructure } from "@/domain/eventStructure";
import { parseUuid } from "@/domain/figureReview";
import { structureReviewHref } from "@/domain/structureReview";
import { StructureReviewForm } from "./StructureReviewForm";
import { StructureSections } from "@/features/library/EventStructureView";
import { ButtonLink, Card, Chip, formatDate } from "@/features/ui";
import type { StructureReviewEvent } from "@/ports/structureReview";
import { repoEvents } from "@/composition";
import { structureItemWarnings } from "@/domain/contentEdit";
import { reportLinks } from "@/domain/reportViewer";
import type { StructureEditRow } from "@/domain/structureReview";
import { EditableField } from "./EditableField";
import { EditWarnings } from "./EditWarnings";
import { CitationJump, ReportSplit } from "./ReportViewer";
import { ReviewChecklistPanel } from "./ReviewChecklistPanel";
import { ReviewHistoryList } from "./ReviewHistoryList";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function StaffOnly({ next }: { next: string }) {
  return (
    <Card>
      <p className="mb-3 text-ink-sub">검수자·관리자만 볼 수 있는 화면이에요. 검수자 계정으로 로그인해 주세요.</p>
      <ButtonLink href={`/login?next=${encodeURIComponent(next)}`}>로그인</ButtonLink>
    </Card>
  );
}

function Counts({ event }: { event: StructureReviewEvent }) {
  return (
    <span className="flex flex-wrap gap-1.5">
      {event.counts.pending > 0 && <Chip tone="caution">게시 전 {event.counts.pending}</Chip>}
      {event.counts.published > 0 && <Chip tone="xp">게시 {event.counts.published}</Chip>}
      {!event.eventPublished && <Chip>사건 미게시</Chip>}
    </span>
  );
}

/** /admin/structure: ?event=가 있으면 상세, 없으면 목록. 세션을 읽으므로 Suspense 안에서 쓴다. */
export async function StructureReviewView({ searchParams }: { searchParams: SearchParams }) {
  if (!structureReview) {
    return (
      <Card>
        <p className="text-ink-sub">검수 기능은 서버(Supabase) 연결 후에 쓸 수 있어요.</p>
      </Card>
    );
  }
  const raw = (await searchParams).event;
  const eventId = parseUuid(Array.isArray(raw) ? raw[0] : raw);
  return eventId ? <Detail eventId={eventId} /> : <List />;
}

async function List() {
  const events = await structureReview!.list();
  if (events === null) return <StaffOnly next={structureReviewHref()} />;
  if (events.length === 0) {
    return (
      <Card>
        <p className="text-ink-sub">아직 적재된 사건 분석이 없어요. 파이프라인 실행 결과가 적재되면 여기에 보여요.</p>
      </Card>
    );
  }
  return (
    <ul className="space-y-3">
      {events.map((e) => (
        <li key={e.id}>
          <Card>
            <p className="text-caption text-ink-sub">
              {formatDate(e.eventDate)} · {e.unit}
            </p>
            <p className="mb-2 font-semibold">{e.title}</p>
            <div className="flex items-center justify-between gap-3">
              <Counts event={e} />
              <ButtonLink variant="ghost" href={structureReviewHref(e.id)}>
                확인 →
              </ButtonLink>
            </div>
          </Card>
        </li>
      ))}
    </ul>
  );
}

async function Detail({ eventId }: { eventId: string }) {
  const d = await structureReview!.detail(eventId);
  if (d === null) return <StaffOnly next={structureReviewHref(eventId)} />;
  if (d === undefined) {
    return (
      <Card>
        <p className="mb-3 text-ink-sub">사건을 찾지 못했어요.</p>
        <ButtonLink variant="ghost" href={structureReviewHref()}>
          목록으로
        </ButtonLink>
      </Card>
    );
  }
  const { event, pending, published } = d;
  return (
    <div className="space-y-4">
      <ReviewChecklistPanel kind="structure" />
      <Card>
        <Link href={structureReviewHref()} className="text-caption text-ink-sub">
          ← 목록
        </Link>
        <p className="mt-2 text-caption text-ink-sub">
          {formatDate(event.eventDate)} · {event.unit}
        </p>
        <p className="mb-2 font-semibold">{event.title}</p>
        <Counts event={event} />
        {!event.eventPublished && (
          <p className="mt-2 text-caption text-ink-sub">사건이 아직 게시되지 않아, 여기서 게시해도 학습자에게는 보이지 않아요.</p>
        )}
        {d.needsAttention && (
          <p className="mt-2 text-caption text-ink-sub">
            🤖 AI 검수루프가 통과시키지 못한 초안이에요. 수치·시각·기기번호와 인용 쪽을 원문과 대조해 주세요.
          </p>
        )}
        {event.folder && (
          <p className="mt-2 text-caption">
            <Link href={`/events/${encodeURIComponent(event.folder)}`} className="text-primary underline-offset-2 hover:underline">
              원문 PDF·학습자 화면 보기 →
            </Link>
          </p>
        )}
      </Card>

      <ReportSplit links={reportLinks(repoEvents.find((e) => e.id === event.folder))}>
        <div className="space-y-4">
          <section aria-label="내용 고치기" className="space-y-3">
            <h2 className="font-semibold">내용 고치기 · 원문 대조</h2>
            <p className="text-caption text-ink-sub">근거 쪽을 누르면 원문 그 쪽이 열려요. 고친 내용은 검수 이력에 남아요.</p>
            <ul className="space-y-3">
              {d.rows.map((row) => (
                <li key={`${row.table}:${row.id}`}>
                  <EditRow row={row} />
                </li>
              ))}
            </ul>
          </section>
          <Card>
            <h2 className="font-semibold">검수 이력</h2>
            <ReviewHistoryList history={d.history} />
          </Card>
        </div>
      </ReportSplit>

      {!isEmptyStructure(pending) && (
        <section className="space-y-3" aria-label="게시 전 내용">
          <h2 className="font-semibold">게시 전 내용</h2>
          <StructureSections structure={pending} reviewed={false} />
          <StructureReviewForm eventId={event.id} action="publish" count={event.counts.pending} eventPublished={event.eventPublished} />
        </section>
      )}

      {!isEmptyStructure(published) && (
        <section className="space-y-3" aria-label="게시된 내용">
          <h2 className="font-semibold">게시된 내용</h2>
          <StructureSections structure={published} />
          <StructureReviewForm eventId={event.id} action="unpublish" count={event.counts.published} eventPublished={event.eventPublished} />
        </section>
      )}
    </div>
  );
}

/** 구조화 한 줄: 머리글·상태·근거 쪽(원문 이동)·규칙 경고 + 고칠 칸 */
function EditRow({ row }: { row: StructureEditRow }) {
  const textColumn = row.table === "lessons" ? "text" : "description";
  const hasPage = row.table === "timeline_items" || row.table === "causes";
  return (
    <Card>
      <p className="flex flex-wrap items-center gap-1.5 text-caption">
        <strong>{row.heading}</strong>
        <Chip tone={row.published ? "xp" : "caution"}>{row.published ? "게시" : "게시 전"}</Chip>
      </p>
      <EditWarnings warnings={structureItemWarnings(row.table, row.text, row.page)} label={`${row.heading} 경고`} />
      <div className="mt-2">
        <EditableField table={row.table} id={row.id} column={textColumn} value={row.text} published={row.published}>
          <p className="whitespace-pre-line">{row.text}</p>
        </EditableField>
      </div>
      {hasPage && (
        <div className="mt-2 text-caption">
          <EditableField table={row.table} id={row.id} column="source_page" value={row.page} published={row.published}>
            {row.page ? (
              <CitationJump doc="investigation" page={row.page}>
                조사보고서 {row.page}쪽
              </CitationJump>
            ) : (
              <span className="text-amber-700 dark:text-amber-300">⚠ 근거 쪽 없음</span>
            )}
          </EditableField>
        </div>
      )}
      {row.table === "actions" && (
        <div className="mt-2 text-caption">
          <EditableField table="actions" id={row.id} column="due_text" value={row.dueText} published={row.published}>
            <span className="text-ink-sub">기한 {row.dueText ?? "-"}</span>
          </EditableField>
        </div>
      )}
    </Card>
  );
}
