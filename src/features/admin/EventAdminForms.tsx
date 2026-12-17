"use client";
import { useActionState, useState } from "react";
import { setCauseTags, setEventSafetyCulture, setEventStatus, setLessonTags, type EventAdminState } from "./eventActions";
import type { ContentStatus } from "@/domain/event";
import { EVENT_ACTION_LABEL, EVENT_STATUS_LABEL, eventStatusNotice } from "@/domain/eventAdmin";
import { CAUSE_TAGS, type CauseTag } from "@/domain/scenario";

const buttonCls = "inline-flex min-h-12 items-center justify-center rounded-button px-5 font-semibold disabled:opacity-60";
const IDLE: EventAdminState = { status: "idle" };

function Message({ state }: { state: EventAdminState }) {
  if (state.status === "idle" || !state.message) return null;
  return (
    <p
      role={state.status === "error" ? "alert" : "status"}
      className={`text-caption ${state.status === "error" ? "text-red-700 dark:text-danger" : "text-ink-sub"}`}
    >
      {state.message}
    </p>
  );
}

/** 안전문화 결여 상향 여부 켜기·끄기 */
export function SafetyCultureForm({ eventId, value }: { eventId: string; value: boolean }) {
  const [state, action, pending] = useActionState(setEventSafetyCulture, IDLE);
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="id" value={eventId} />
      <input type="hidden" name="value" value={String(!value)} />
      <p>
        지금: <strong>{value ? "안전문화 결여로 등급 상향됨" : "상향 아님"}</strong>
      </p>
      <button type="submit" disabled={pending} className={`${buttonCls} border border-line`}>
        {pending ? "저장 중…" : value ? "상향 표시 빼기" : "상향으로 표시"}
      </button>
      <Message state={state} />
    </form>
  );
}

/** 상태 변경: 고른 상태를 영향 안내와 함께 한 번 더 확인한 뒤에만 서버 액션을 부른다 */
export function EventStatusForm({
  eventId,
  current,
  actions,
}: {
  eventId: string;
  current: ContentStatus;
  actions: ContentStatus[];
}) {
  const [state, action, pending] = useActionState(setEventStatus, IDLE);
  const [chosen, setChosen] = useState<ContentStatus | null>(null);

  if (!chosen) {
    return (
      <div className="space-y-2">
        <Message state={state} />
        <div className="flex flex-wrap gap-2">
          {actions.map((to) => (
            <button
              key={to}
              type="button"
              onClick={() => setChosen(to)}
              className={`${buttonCls} ${to === "published" ? "bg-primary text-on-primary" : "border border-line"}`}
            >
              {EVENT_ACTION_LABEL[to]}
            </button>
          ))}
        </div>
      </div>
    );
  }

  return (
    <form
      action={(form) => {
        setChosen(null);
        action(form);
      }}
      className="space-y-3 rounded-card border border-line bg-bg p-3"
    >
      <input type="hidden" name="id" value={eventId} />
      <input type="hidden" name="from" value={current} />
      <input type="hidden" name="to" value={chosen} />
      <p className="text-caption">
        상태를 <strong>{EVENT_STATUS_LABEL[current]}</strong>에서 <strong>{EVENT_STATUS_LABEL[chosen]}</strong>(으)로 바꿀까요?{" "}
        {eventStatusNotice(current, chosen)}
      </p>
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={pending}
          className={`${buttonCls} flex-1 ${chosen === "published" ? "bg-primary text-on-primary" : "border border-primary text-primary"}`}
        >
          {pending ? "처리 중…" : `${EVENT_ACTION_LABEL[chosen]} 확인`}
        </button>
        <button type="button" onClick={() => setChosen(null)} className={`${buttonCls} border border-line`}>
          취소
        </button>
      </div>
    </form>
  );
}

/** 원인 또는 교훈 1개의 원인유형 태그 고르기 + 저장 */
export function CauseTagsForm({
  target,
  id,
  tags,
  label,
}: {
  /** 원인(causes) 또는 교훈(lessons)의 태그 */
  target: "cause" | "lesson";
  id: string;
  tags: CauseTag[];
  label: string;
}) {
  const [state, action, pending] = useActionState(target === "cause" ? setCauseTags : setLessonTags, IDLE);
  return (
    // key: 저장 뒤 폼이 처음 값으로 되돌아가므로(React 폼 액션), 태그가 바뀌면 새 값으로 다시 그린다
    <form key={tags.join("|")} action={action} className="space-y-2">
      <input type="hidden" name="id" value={id} />
      <fieldset>
        <legend className="sr-only">{label} 원인유형 태그</legend>
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          {CAUSE_TAGS.map((t) => (
            <label key={t} className="inline-flex min-h-12 items-center gap-2 text-caption">
              <input type="checkbox" name="tags" value={t} defaultChecked={tags.includes(t)} className="size-5" />
              {t}
            </label>
          ))}
        </div>
      </fieldset>
      <button type="submit" disabled={pending} className={`${buttonCls} border border-line`} aria-label={`${label} 태그 저장`}>
        {pending ? "저장 중…" : "태그 저장"}
      </button>
      <Message state={state} />
    </form>
  );
}
