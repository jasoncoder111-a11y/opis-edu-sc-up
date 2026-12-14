import { eventStructureReader } from "@/composition.server";
import {
  ACTION_TERM_LABEL,
  CAUSE_ANALYST_LABEL,
  CAUSE_LEVEL_LABEL,
  isEmptyStructure,
  timelineByDate,
  type EventStructure,
} from "@/domain/eventStructure";
import { ButtonLink, Card, Chip, ContentLabel, formatDate } from "@/features/ui";

const PageRef = ({ page }: { page: number | null }) =>
  page ? <span className="ml-1 whitespace-nowrap text-caption text-ink-sub">조사보고서 {page}쪽</span> : null;

/**
 * 사건 상세의 타임라인·원인·조치·교훈 (F-LIB-03). 사람이 게시한 내용만 보여 준다.
 * 세션을 읽으므로 Suspense 안에서 쓴다.
 */
export async function EventStructureView({ eventId }: { eventId: string }) {
  if (!eventStructureReader) {
    return <Notice>보고서에서 추출·검수한 내용이 이곳에 들어와요 (콘텐츠 파이프라인 준비 중).</Notice>;
  }
  const structure = await eventStructureReader.getPublished(eventId);
  if (structure === null) {
    return (
      <Card>
        <div className="flex items-center justify-between gap-3">
          <p className="text-ink-sub">로그인하면 타임라인과 원인 분석을 볼 수 있어요.</p>
          <ButtonLink href={`/login?next=${encodeURIComponent(`/events/${eventId}`)}`}>로그인</ButtonLink>
        </div>
      </Card>
    );
  }
  if (isEmptyStructure(structure)) return <Notice>이 사건의 타임라인과 원인 분석은 검수 후 열려요.</Notice>;
  return <StructureSections structure={structure} />;
}

function Notice({ children }: { children: React.ReactNode }) {
  return (
    <Card>
      <h2 className="mb-2 font-semibold">사건 분석</h2>
      <p className="text-ink-sub">{children}</p>
    </Card>
  );
}

/** reviewed=false는 검수 화면의 게시 전 내용: "사람 검수" 표시 대신 미검수 표시를 단다 */
export function StructureSections({ structure, reviewed = true }: { structure: EventStructure; reviewed?: boolean }) {
  const { timeline, causes, actions, lessons } = structure;
  return (
    <>
      {timeline.length > 0 && (
        <Card>
          <h2 className="font-semibold">타임라인</h2>
          <div className="mb-3 mt-1">
            <ContentLabel reviewed={reviewed} />
          </div>
          <div className="space-y-4">
            {timelineByDate(timeline).map((group, i) => (
              <section key={`${group.date ?? "none"}-${i}`}>
                {group.date && <h3 className="mb-2 text-caption font-semibold text-ink-sub">{formatDate(group.date)}</h3>}
                <ol className="space-y-2 border-l border-line pl-3">
                  {group.items.map((t) => (
                    <li key={t.seq}>
                      <p className="text-caption text-ink-sub">
                        {t.time ?? "시각 미상"}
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
      )}

      {causes.length > 0 && (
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
      )}

      {actions.length > 0 && (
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
      )}

      {lessons.length > 0 && (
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
      )}
    </>
  );
}
