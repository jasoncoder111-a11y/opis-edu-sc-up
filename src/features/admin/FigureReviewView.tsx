import Link from "next/link";
import { setFigureStatus } from "./figureActions";
import { figureReview } from "@/composition.server";
import {
  aiCaptionLabel,
  bulkPublishCount,
  FIGURE_ACTION_LABEL,
  FIGURE_STATUS_LABEL,
  FIGURE_STATUSES,
  figureActions,
  figureReviewHref,
  pageCount,
  parseFigureFilter,
  totalCount,
  type FigureReviewFilter,
  type FigureStatus,
} from "@/domain/figureReview";
import type { FigureReviewEvent, FigureReviewItem } from "@/ports/figureReview";
import { ButtonLink, Card, Chip, formatDate } from "@/features/ui";
import { BulkPublishForm } from "./BulkPublishForm";

const inputCls = "min-h-12 w-full rounded-button border border-line bg-surface px-4";
const smallButton = "min-h-12 rounded-button border border-line px-3 text-caption";
const STATUS_TONE: Record<FigureStatus, "neutral" | "caution" | "xp"> = {
  draft: "neutral",
  review: "caution",
  published: "xp",
};

function eventLabel(e: FigureReviewEvent): string {
  return `${formatDate(e.eventDate)} ${e.unit} · ${e.title}`;
}

function figureName(f: FigureReviewItem): string {
  return [f.page ? `${f.page}쪽` : null, f.figureNo].filter(Boolean).join(" ") || "그림";
}

/** 그림 검수·게시 (T6.3 일부). 세션을 읽으므로 Suspense 안에서 쓴다. 관리자만 데이터를 본다. */
export async function FigureReviewView({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (!figureReview) {
    return (
      <Card>
        <p className="text-ink-sub">관리자 기능은 서버(Supabase) 연결 후에 열려요. 지금은 체험(로컬) 모드예요.</p>
      </Card>
    );
  }
  const requested = parseFigureFilter(await searchParams);
  const data = await figureReview.load(requested);
  if (!data) {
    return (
      <Card>
        <p className="mb-3 text-ink-sub">관리자만 볼 수 있는 화면이에요. 관리자 계정으로 로그인해 주세요.</p>
        <ButtonLink href="/login?next=/admin/figures">로그인</ButtonLink>
      </Card>
    );
  }

  const filter: FigureReviewFilter = { ...requested, page: data.page };
  const events = new Map(data.events.map((e) => [e.id, e]));
  const selected = filter.eventId ? events.get(filter.eventId) : undefined;
  const pages = pageCount(data.total);
  const all = totalCount(data.counts);

  return (
    <div className="space-y-4">
      <Card>
        <form method="get" action="/admin/figures" className="space-y-3">
          <label className="block space-y-1">
            <span className="text-caption text-ink-sub">사건</span>
            <select name="event" defaultValue={filter.eventId ?? ""} className={inputCls}>
              <option value="">전체 사건 ({data.events.length}건)</option>
              {data.events.map((e) => (
                <option key={e.id} value={e.id}>
                  {eventLabel(e)} ({e.figureCount})
                </option>
              ))}
            </select>
          </label>
          <label className="block space-y-1">
            <span className="text-caption text-ink-sub">상태</span>
            <select name="status" defaultValue={filter.status ?? ""} className={inputCls}>
              <option value="">전체 상태</option>
              {FIGURE_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {FIGURE_STATUS_LABEL[s]}
                </option>
              ))}
            </select>
          </label>
          <button
            type="submit"
            className="inline-flex min-h-12 w-full items-center justify-center rounded-button bg-primary px-5 font-semibold text-on-primary"
          >
            보기
          </button>
        </form>
      </Card>

      <Card>
        <h2 className="mb-2 font-semibold">{selected ? eventLabel(selected) : filter.eventId ? "선택한 사건 (그림 없음)" : "전체 사건"}</h2>
        <ul aria-label="상태별 그림 수" className="flex flex-wrap gap-2">
          <li>
            <Link href={figureReviewHref({ ...filter, status: null, page: 1 })} className="inline-flex min-h-12 items-center">
              <Chip tone={filter.status === null ? "grade" : "neutral"}>전체 {all}</Chip>
            </Link>
          </li>
          {FIGURE_STATUSES.map((s) => (
            <li key={s}>
              <Link href={figureReviewHref({ ...filter, status: s, page: 1 })} className="inline-flex min-h-12 items-center">
                <Chip tone={filter.status === s ? "grade" : STATUS_TONE[s]}>
                  {FIGURE_STATUS_LABEL[s]} {data.counts[s]}
                </Chip>
              </Link>
            </li>
          ))}
        </ul>
        {selected && !selected.eventPublished && (
          <p className="mt-2 text-caption text-ink-sub">이 사건은 아직 게시 전이라, 그림을 게시해도 사건이 게시될 때 학습자에게 보여요.</p>
        )}
        {selected && (
          <div className="mt-3">
            <BulkPublishForm
              eventId={selected.id}
              eventLabel={eventLabel(selected)}
              pendingCount={bulkPublishCount(data.counts, data.unreviewedPublished)}
            />
          </div>
        )}
      </Card>

      {data.items.length === 0 ? (
        <Card>
          <p className="text-ink-sub">조건에 맞는 그림이 없어요.</p>
        </Card>
      ) : (
        <ul aria-label="그림 목록" className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {data.items.map((f) => {
            const name = figureName(f);
            const ev = events.get(f.eventId);
            return (
              <li key={f.id} className="flex flex-col overflow-hidden rounded-card border border-line bg-surface shadow-card">
                {f.url ? (
                  <a href={f.url} target="_blank" rel="noreferrer" className="block overflow-hidden bg-white">
                    {/* 서명 URL은 1시간마다 바뀌어 next/image 최적화를 쓰지 않는다 */}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={f.url}
                      alt={f.aiAlt ?? f.caption ?? `보고서 ${name}`}
                      loading="lazy"
                      className="aspect-[4/3] w-full object-contain"
                      style={f.rotation ? { transform: `rotate(${f.rotation}deg)` } : undefined}
                    />
                  </a>
                ) : (
                  <div className="flex aspect-[4/3] items-center justify-center bg-bg text-caption text-ink-sub">이미지 없음</div>
                )}
                <div className="flex flex-1 flex-col gap-1.5 p-2">
                  <p className="flex flex-wrap items-center gap-1.5 text-caption">
                    <Chip tone={STATUS_TONE[f.status]}>{FIGURE_STATUS_LABEL[f.status]}</Chip>
                    {f.status === "published" && !f.qaPassed && <Chip tone="caution">미검수</Chip>}
                    <span>{name}</span>
                  </p>
                  {f.caption ? (
                    <p className="line-clamp-2 text-caption">{f.caption}</p>
                  ) : !f.aiCaption ? (
                    <p className="text-caption text-ink-sub">캡션 없음</p>
                  ) : null}
                  {(f.aiCaption || f.aiAlt) && (
                    <div className="space-y-0.5 rounded-button bg-bg p-1.5 text-caption">
                      <p className="text-ink-sub">🤖 {aiCaptionLabel(f.status, f.qaPassed)}</p>
                      {f.aiCaption && <p className="line-clamp-2">{f.aiCaption}</p>}
                      {f.aiAlt && <p className="line-clamp-3 text-ink-sub">대체 텍스트: {f.aiAlt}</p>}
                    </div>
                  )}
                  {ev && !selected && <p className="truncate text-caption text-ink-sub">{eventLabel(ev)}</p>}
                  <div className="mt-auto flex flex-wrap gap-1.5 pt-1">
                    {figureActions(f.status, f.qaPassed).map((to) => (
                      <form key={to} action={setFigureStatus}>
                        <input type="hidden" name="id" value={f.id} />
                        <input type="hidden" name="status" value={to} />
                        <button
                          type="submit"
                          className={to === "published" ? `${smallButton} border-primary text-primary` : smallButton}
                          aria-label={`${name} 그림 ${FIGURE_ACTION_LABEL[to]}`}
                        >
                          {FIGURE_ACTION_LABEL[to]}
                        </button>
                      </form>
                    ))}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {pages > 1 && (
        <nav aria-label="쪽 이동" className="flex items-center justify-between gap-3">
          {filter.page > 1 ? (
            <ButtonLink variant="ghost" href={figureReviewHref({ ...filter, page: filter.page - 1 })}>
              ← 이전
            </ButtonLink>
          ) : (
            <span />
          )}
          <p className="text-caption text-ink-sub">
            {filter.page} / {pages}쪽 · {data.total}장
          </p>
          {filter.page < pages ? (
            <ButtonLink variant="ghost" href={figureReviewHref({ ...filter, page: filter.page + 1 })}>
              다음 →
            </ButtonLink>
          ) : (
            <span />
          )}
        </nav>
      )}
    </div>
  );
}
