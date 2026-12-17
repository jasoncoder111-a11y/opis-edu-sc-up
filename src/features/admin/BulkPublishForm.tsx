"use client";
import { useActionState, useState } from "react";
import { publishEventFigures, type FigureBulkState } from "./figureActions";

const buttonCls = "inline-flex min-h-12 items-center justify-center rounded-button px-5 font-semibold disabled:opacity-60";

/** 한 사건 그림 모두 게시: 한 번 더 확인한 뒤에만 서버 액션을 부른다 */
export function BulkPublishForm({
  eventId,
  eventLabel,
  pendingCount,
}: {
  eventId: string;
  eventLabel: string;
  pendingCount: number;
}) {
  const [state, action, pending] = useActionState<FigureBulkState, FormData>(publishEventFigures, { status: "idle" });
  const [confirming, setConfirming] = useState(false);

  const message =
    state.status !== "idle" && state.message ? (
      <p
        role={state.status === "error" ? "alert" : "status"}
        className={`text-caption ${state.status === "error" ? "text-red-700 dark:text-danger" : "text-ink-sub"}`}
      >
        {state.message}
      </p>
    ) : null;

  if (pendingCount === 0) {
    return (
      <div className="space-y-2">
        {message}
        <p className="text-caption text-ink-sub">이 사건의 그림은 모두 게시·검수됐어요.</p>
      </div>
    );
  }

  if (!confirming) {
    return (
      <div className="space-y-2">
        {message}
        <button type="button" onClick={() => setConfirming(true)} className={`${buttonCls} w-full border border-primary text-primary`}>
          이 사건 그림 모두 게시
        </button>
      </div>
    );
  }

  return (
    <form
      action={(form) => {
        setConfirming(false);
        action(form);
      }}
      className="space-y-3 rounded-card border border-line bg-bg p-3"
    >
      <input type="hidden" name="eventId" value={eventId} />
      <p className="text-caption">
        <strong>{eventLabel}</strong>의 게시 전·검수 전 그림 {pendingCount}장을 모두 게시할까요? 게시한 그림은 검수 완료로 기록되고
        학습자에게 보여요.
      </p>
      <div className="flex gap-2">
        <button type="submit" disabled={pending} className={`${buttonCls} flex-1 bg-primary text-on-primary`}>
          {pending ? "게시 중…" : `${pendingCount}장 모두 게시`}
        </button>
        <button type="button" onClick={() => setConfirming(false)} className={`${buttonCls} border border-line`}>
          취소
        </button>
      </div>
    </form>
  );
}
