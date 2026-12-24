import type { ReactNode } from "react";
import { eventStructureReader, provenanceReader } from "@/composition.server";
import type { OpisEvent } from "@/domain/event";
import { mascotFor } from "@/domain/mascot";
import { MascotSlot } from "@/features/mascot/Woongzzi";
import {
  ACTION_TERM_LABEL,
  CAUSE_ANALYST_LABEL,
  CAUSE_LEVEL_LABEL,
  isEmptyStructure,
  structureSummary,
  timelineByDate,
  type ActionEntry,
  type CauseEntry,
  type EventStructure,
  type LessonEntry,
  type TimelineEntry,
} from "@/domain/eventStructure";
import { ButtonLink, Card, Chip, ContentLabel, formatDate } from "@/features/ui";
import { LabelWithSource } from "@/features/ui/ProvenanceSheet";
import { Tabs } from "@/features/ui/Tabs";

const PageRef = ({ page }: { page: number | null }) =>
  page ? <span className="ml-1 whitespace-nowrap text-caption text-ink-sub">조사보고서 {page}쪽</span> : null;

/**
 * 사건 상세 탭: 요약 | 타임라인 | 원인 | 그림 | 원문 (F-LIB-03, UX 5.6).
 * 요약·타임라인·원인은 사람이 게시한 구조화 내용만 쓴다. 그림·원문은 페이지가 만들어 넘긴다.
 * 세션을 읽으므로 Suspense 안에서 쓴다.
 */
export async function EventDetailTabs({
  event,
  figures,
  original,
}: {
  event: Pick<OpisEvent, "id" | "eventDate" | "files">;
  figures: ReactNode;
  original: ReactNode;
}) {
  const eventId = event.id;
  const structure = eventStructureReader ? await eventStructureReader.getPublished(eventId) : undefined;
  // ⓘ 출처: 게시된 구조화 내용이 있을 때만 읽는다 (05_UXUI 7-1)
  const provenance =
    structure && !isEmptyStructure(structure) && provenanceReader ? await provenanceReader.forEventStructure(eventId) : null;

  const panel = (title: string, body: (s: EventStructure) => ReactNode, empty: (s: EventStructure) => boolean) => {
    if (structure === undefined) {
      return <Notice title={title}>보고서에서 추출·검수한 내용이 이곳에 들어와요 (콘텐츠 파이프라인 준비 중).</Notice>;
    }
    if (structure === null) return <LoginNotice eventId={eventId} title={title} />;
    if (empty(structure)) return <Notice title={title}>이 사건의 {title}은 검수 후 열려요.</Notice>;
    return (
      <>
        <LabelWithSource reviewed provenance={provenance} rubric="structure" event={event} />
        {body(structure)}
      </>
    );
  };

  return (
    <Tabs
      label="사건 상세"
      tabs={[
        {
          id: "summary",
          label: "요약",
          content: panel("3분 요약", (s) => <SummarySection structure={s} />, (s) => {
            const sum = structureSummary(s);
            return sum.causeChain.length + sum.keyLessons.length + sum.decisionPoints === 0;
          }),
        },
        {
          id: "timeline",
          label: "타임라인",
          content: panel("타임라인", (s) => <TimelineSection timeline={s.timeline} />, (s) => s.timeline.length === 0),
        },
        {
          id: "causes",
          label: "원인",
          content: panel(
            "원인 분석",
            (s) => (
              <>
                <CausesSection causes={s.causes} />
                <ActionsSection actions={s.actions} />
                <LessonsSection lessons={s.lessons} />
              </>
            ),
            (s) => s.causes.length + s.actions.length + s.lessons.length === 0,
          ),
        },
        { id: "figures", label: "그림", content: figures },
        { id: "original", label: "원문", content: original, guide: "event-original" },
      ]}
    />
  );
}

function Notice({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card>
      <h2 className="mb-2 font-semibold">{title}</h2>
      <p className="text-ink-sub">{children}</p>
    </Card>
  );
}

function LoginNotice({ eventId, title }: { eventId: string; title: string }) {
  return (
    <Card>
      <h2 className="mb-2 font-semibold">{title}</h2>
      <div className="flex items-center justify-between gap-3">
        <p className="text-ink-sub">로그인하면 타임라인과 원인 분석을 볼 수 있어요.</p>
        <ButtonLink href={`/login?next=${encodeURIComponent(`/events/${eventId}`)}`}>로그인</ButtonLink>
      </div>
    </Card>
  );
}

/** 3분 요약: 게시된 내용에서 원인 사슬(단계마다 하나)·판단 지점 수·핵심 교훈 3개만 뽑는다. 새 문장을 만들지 않는다 */
function SummarySection({ structure }: { structure: EventStructure }) {
  const { causeChain, keyLessons, decisionPoints } = structureSummary(structure);
  return (
    <Card>
      <div className="mb-3 flex items-center gap-2">
        <MascotSlot placement={mascotFor({ screen: "eventSummary" })} />
        <h2 className="font-semibold">3분 요약</h2>
      </div>
      <div className="space-y-4">
        {causeChain.length > 0 && (
          <section>
            <h3 className="mb-2 text-caption font-semibold text-ink-sub">원인 사슬</h3>
            <ol className="space-y-2">
              {causeChain.map((c) => (
                <li key={c.level}>
                  <Chip>{CAUSE_LEVEL_LABEL[c.level]}</Chip>
                  <p className="mt-1">{c.description}</p>
                </li>
              ))}
            </ol>
          </section>
        )}
        {decisionPoints > 0 && (
          <p className="text-caption text-ink-sub">타임라인에 판단 지점이 {decisionPoints}곳 있어요. 타임라인 탭에서 그때 알던 정보를 따라가 보세요.</p>
        )}
        {keyLessons.length > 0 && (
          <section>
            <h3 className="mb-2 text-caption font-semibold text-ink-sub">핵심 교훈</h3>
            <ul className="list-disc space-y-1 pl-5">
              {keyLessons.map((l, i) => (
                <li key={i}>{l.text}</li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </Card>
  );
}

function TimelineSection({ timeline }: { timeline: TimelineEntry[] }) {
  return (
    <Card>
      <h2 className="mb-3 font-semibold">타임라인</h2>
      <div className="space-y-4">
        {timelineByDate(timeline).map((group, i) => (
          <section key={`${group.date ?? "none"}-${i}`}>
            {group.date && <h3 className="mb-2 text-caption font-semibold text-ink-sub">{formatDate(group.date)}</h3>}
            <ol className="space-y-2 border-l border-line pl-3">
              {group.items.map((t) => (
                <li key={t.seq}>
                  <p className="text-caption text-ink-sub">
                    <span className="tabular-nums">{t.time ?? "시각 미상"}</span>
                    {t.actor ? ` · ${t.actor}` : ""}
                    {t.isDecisionPoint && (
                      <span className="ml-2">
                        <Chip tone="grade">판단 지점</Chip>
                      </span>
                    )}
                  </p>
                  <p>
                    {t.description}
                    <PageRef page={t.page} />
                  </p>
                </li>
              ))}
            </ol>
          </section>
        ))}
      </div>
    </Card>
  );
}

function CausesSection({ causes }: { causes: CauseEntry[] }) {
  if (causes.length === 0) return null;
  return (
    <Card>
      <h2 className="mb-3 font-semibold">원인 사슬</h2>
      <ol className="space-y-3">
        {causes.map((c, i) => (
          <li key={i} className="rounded-card border border-line p-3">
            <p className="mb-1 flex flex-wrap items-center gap-2 text-caption text-ink-sub">
              <Chip>{CAUSE_LEVEL_LABEL[c.level]}</Chip>
              {CAUSE_ANALYST_LABEL[c.analyst]}
            </p>
            <p>
              {c.description}
              <PageRef page={c.page} />
            </p>
            {c.tags.length > 0 && <p className="mt-1 text-caption text-ink-sub">{c.tags.join(" · ")}</p>}
          </li>
        ))}
      </ol>
    </Card>
  );
}

function ActionsSection({ actions }: { actions: ActionEntry[] }) {
  if (actions.length === 0) return null;
  return (
    <Card>
      <h2 className="mb-3 font-semibold">조치</h2>
      <ul className="space-y-2">
        {actions.map((a, i) => (
          <li key={i}>
            <p className="text-caption text-ink-sub">
              {ACTION_TERM_LABEL[a.term]}
              {a.dueText ? ` · ${a.dueText}` : ""}
            </p>
            <p>{a.description}</p>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function LessonsSection({ lessons }: { lessons: LessonEntry[] }) {
  if (lessons.length === 0) return null;
  return (
    <Card>
      <h2 className="mb-3 font-semibold">교훈</h2>
      <ul className="list-disc space-y-2 pl-5">
        {lessons.map((l, i) => (
          <li key={i}>
            {l.text}
            {l.tags.length > 0 && <span className="ml-1 text-caption text-ink-sub">{l.tags.join(" · ")}</span>}
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** 검수 화면용: 네 영역을 한 번에. reviewed=false는 게시 전 내용이라 미검수 표시를 단다 */
export function StructureSections({ structure, reviewed = true }: { structure: EventStructure; reviewed?: boolean }) {
  if (isEmptyStructure(structure)) return null;
  return (
    <>
      <ContentLabel reviewed={reviewed} kind="structure" />
      {structure.timeline.length > 0 && <TimelineSection timeline={structure.timeline} />}
      <CausesSection causes={structure.causes} />
      <ActionsSection actions={structure.actions} />
      <LessonsSection lessons={structure.lessons} />
    </>
  );
}
