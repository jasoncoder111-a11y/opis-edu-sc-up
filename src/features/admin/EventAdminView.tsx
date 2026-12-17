import Link from "next/link";
import { eventAdmin } from "@/composition.server";
import type { ContentStatus } from "@/domain/event";
import {
  EVENT_STATUS_LABEL,
  EVENT_STATUSES,
  eventAdminHref,
  eventStatusActions,
  INES_GRADES,
  parseEventAdminFilter,
  type EventAdminFilter,
} from "@/domain/eventAdmin";
import { CAUSE_ANALYST_LABEL, CAUSE_LEVEL_LABEL } from "@/domain/eventStructure";
import type { AdminEventItem } from "@/ports/eventAdmin";
import { ButtonLink, Card, Chip, EventChips, formatDate } from "@/features/ui";
import { CauseTagsForm, EventStatusForm, SafetyCultureForm } from "./EventAdminForms";

const inputCls = "min-h-12 w-full rounded-button border border-line bg-surface px-4";
const STATUS_TONE: Record<ContentStatus, "neutral" | "caution" | "xp"> = { draft: "neutral", review: "caution", published: "xp" };

function eventLabel(e: AdminEventItem): string {
  return `${formatDate(e.eventDate)} ${e.unit} · ${e.title}`;
}

type Params = Promise<Record<string, string | string[] | undefined>>;

/** 사건 관리 (T6.2). 세션을 읽으므로 Suspense 안에서 쓴다. 관리자만 데이터를 본다. */
export async function EventAdminView({ searchParams }: { searchParams: Params }) {
  if (!eventAdmin) {
    return (
      <Card>
        <p className="text-ink-sub">관리자 기능은 서버(Supabase) 연결 후에 열려요. 지금은 체험(로컬) 모드예요.</p>
      </Card>
    );
  }
  const filter = parseEventAdminFilter(await searchParams);
  return filter.id ? <EventDetail eventId={filter.id} /> : <EventList filter={filter} />;
}

function AdminOnly({ next }: { next: string }) {
  return (
    <Card>
      <p className="mb-3 text-ink-sub">관리자만 볼 수 있는 화면이에요. 관리자 계정으로 로그인해 주세요.</p>
      <ButtonLink href={`/login?next=${encodeURIComponent(next)}`}>로그인</ButtonLink>
    </Card>
  );
}

async function EventList({ filter }: { filter: EventAdminFilter }) {
  const events = await eventAdmin!.list(filter);
  if (!events) return <AdminOnly next={eventAdminHref(filter)} />;

  return (
    <div className="space-y-4">
      <Card>
        <form method="get" action="/admin/events" className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <label className="block space-y-1">
            <span className="text-caption text-ink-sub">상태</span>
            <select name="status" defaultValue={filter.status ?? ""} className={inputCls}>
              <option value="">전체 상태</option>
              {EVENT_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {EVENT_STATUS_LABEL[s]}
                </option>
              ))}
            </select>
          </label>
          <label className="block space-y-1">
            <span className="text-caption text-ink-sub">등급</span>
            <select name="grade" defaultValue={filter.grade ?? ""} className={inputCls}>
              <option value="">전체 등급</option>
              {INES_GRADES.map((g) => (
                <option key={g} value={g}>
                  {g}등급
                </option>
              ))}
            </select>
          </label>
          <button
            type="submit"
            className="inline-flex min-h-12 items-center justify-center rounded-button bg-primary px-5 font-semibold text-on-primary"
          >
            보기
          </button>
        </form>
      </Card>

      <Card>
        <h2 className="mb-3 font-semibold">사건 ({events.length})</h2>
        {events.length === 0 ? (
          <p className="text-ink-sub">조건에 맞는 사건이 없어요.</p>
        ) : (
          <div className="overflow-x-auto">
            <table aria-label="사건 목록" className="w-full text-left text-caption">
              <thead className="text-ink-sub">
                <tr className="border-b border-line">
                  <th scope="col" className="py-2 pr-3 font-normal">날짜</th>
                  <th scope="col" className="py-2 pr-3 font-normal">호기</th>
                  <th scope="col" className="py-2 pr-3 font-normal">제목</th>
                  <th scope="col" className="py-2 pr-3 font-normal">등급·안전문화</th>
                  <th scope="col" className="py-2 pr-3 font-normal">상태</th>
                  <th scope="col" className="py-2 font-normal">폴더</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {events.map((e) => (
                  <tr key={e.id}>
                    <td className="whitespace-nowrap py-2 pr-3">{formatDate(e.eventDate)}</td>
                    <td className="whitespace-nowrap py-2 pr-3">{e.unit}</td>
                    <td className="py-2 pr-3">
                      <Link href={eventAdminHref({ id: e.id })} className="text-primary underline-offset-2 hover:underline">
                        {e.title}
                      </Link>
                    </td>
                    <td className="py-2 pr-3">
                      <EventChips event={e} />
                    </td>
                    <td className="py-2 pr-3">
                      <Chip tone={STATUS_TONE[e.status]}>{EVENT_STATUS_LABEL[e.status]}</Chip>
                    </td>
                    <td className="break-all py-2 text-ink-sub">{e.folder ?? "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

async function EventDetail({ eventId }: { eventId: string }) {
  const event = await eventAdmin!.detail(eventId);
  if (event === null) return <AdminOnly next={eventAdminHref({ id: eventId })} />;
  if (event === undefined) {
    return (
      <Card>
        <p className="mb-3 text-ink-sub">사건을 찾지 못했어요.</p>
        <ButtonLink variant="ghost" href="/admin/events">
          ← 사건 목록
        </ButtonLink>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <Link href="/admin/events" className="text-caption text-ink-sub">
        ← 사건 목록
      </Link>
      <Card>
        <h2 className="mb-1 font-semibold">{eventLabel(event)}</h2>
        <p className="flex flex-wrap items-center gap-1.5 text-caption text-ink-sub">
          <EventChips event={event} />
          <Chip tone={STATUS_TONE[event.status]}>{EVENT_STATUS_LABEL[event.status]}</Chip>
          {event.folder && <span className="break-all">{event.folder}</span>}
        </p>
      </Card>

      <Card>
        <h3 className="mb-2 font-semibold">게시 상태</h3>
        <EventStatusForm eventId={event.id} current={event.status} actions={eventStatusActions(event.status)} />
      </Card>

      <Card>
        <h3 className="mb-1 font-semibold">안전문화 결여 상향 여부</h3>
        <p className="mb-2 text-caption text-ink-sub">등급평가 보고서에서 안전문화 결여로 등급이 올라갔는지 확인해 보정해요.</p>
        <SafetyCultureForm eventId={event.id} value={event.safetyCultureUpgrade} />
      </Card>

      <Card>
        <h3 className="mb-1 font-semibold">원인유형 태그 ({event.causes.length})</h3>
        <p className="mb-3 text-caption text-ink-sub">
          원인마다 태그를 한 개 이상 골라요. 원인 내용과 게시는 사건 분석 검수에서 해요. 게시 전 원인은 파이프라인이 다시 적재하면 새로
          만들어져 보정이 사라질 수 있어요.
        </p>
        {event.causes.length === 0 ? (
          <p className="text-ink-sub">아직 적재된 원인 분석이 없어요.</p>
        ) : (
          <ul aria-label="원인 목록" className="divide-y divide-line">
            {event.causes.map((c, i) => {
              const label = `원인 ${i + 1}`;
              return (
                <li key={c.id} className="space-y-2 py-3">
                  <p className="flex flex-wrap items-center gap-1.5 text-caption text-ink-sub">
                    <span>{label}</span>
                    <Chip>{CAUSE_LEVEL_LABEL[c.level]}</Chip>
                    <Chip>{CAUSE_ANALYST_LABEL[c.analyst]}</Chip>
                    <Chip tone={c.published ? "xp" : "neutral"}>{c.published ? "게시" : "게시 전"}</Chip>
                  </p>
                  <p>{c.description}</p>
                  <CauseTagsForm target="cause" id={c.id} tags={c.tags} label={label} />
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <Card>
        <h3 className="mb-1 font-semibold">교훈 원인유형 태그 ({event.lessons.length})</h3>
        <p className="mb-3 text-caption text-ink-sub">
          교훈마다 태그를 한 개 이상 골라요. 교훈 내용과 게시는 사건 분석 검수에서 해요. 게시 전 교훈은 파이프라인이 다시 적재하면 새로
          만들어져 보정이 사라질 수 있어요.
        </p>
        {event.lessons.length === 0 ? (
          <p className="text-ink-sub">아직 적재된 교훈이 없어요.</p>
        ) : (
          <ul aria-label="교훈 목록" className="divide-y divide-line">
            {event.lessons.map((l, i) => {
              const label = `교훈 ${i + 1}`;
              return (
                <li key={l.id} className="space-y-2 py-3">
                  <p className="flex flex-wrap items-center gap-1.5 text-caption text-ink-sub">
                    <span>{label}</span>
                    <Chip tone={l.published ? "xp" : "neutral"}>{l.published ? "게시" : "게시 전"}</Chip>
                  </p>
                  <p>{l.text}</p>
                  <CauseTagsForm target="lesson" id={l.id} tags={l.tags} label={label} />
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}
