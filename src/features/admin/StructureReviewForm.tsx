"use client";
import { useActionState, useState } from "react";
import { applyStructureReview, type StructureReviewState } from "./structureActions";
import type { StructureAction } from "@/domain/structureReview";

const buttonCls = "inline-flex min-h-12 items-center justify-center rounded-button px-5 font-semibold disabled:opacity-60";

/** 한 사건의 구조화 내용 게시·내리기: 한 번 더 확인한 뒤에만 서버 액션을 부른다 */
export function StructureReviewForm({
  eventId,
  action,
  count,
  eventPublished,
}: {
  eventId: string;
  action: StructureAction;
  count: number;
  eventPublished: boolean;
}) {
  const [state, run, pending] = useActionState<StructureReviewState, FormData>(applyStructureReview, { status: "idle" });
  const [confirming, setConfirming] = useState(false);
  const publish = action === "publish";

  const message =
    state.status !== "idle" && state.message ? (
      <p role={state.status === "error" ? "alert" : "status"} className={`text-caption ${state.status === "error" ? "text-red-700 dark:text-danger" : "text-ink-sub"}`}>
        {state.message}
      </p>
    ) : null;

  if (count === 0) return message;

  if (!confirming) {
    return (
      <div className="space-y-2">
        {message}
        <button
          type="button"
          onClick={() => setConfirming(true)}
          className={`${buttonCls} w-full border ${publish ? "border-primary text-primary" : "border-line"}`}
        >
          {publish ? `게시 전 ${count}개 항목 게시` : `게시된 ${count}개 항목 내리기`}
        </button>
      </div>
    );
  }

  return (
    <form
      action={(form) => {
        setConfirming(false);
        run(form);
      }}
      className="space-y-3 rounded-card border border-line bg-bg p-3"
    >
      <input type="hidden" name="eventId" value={eventId} />
      <input type="hidden" name="action" value={action} />
      <p className="text-caption">
        {publish
          ? `아래 게시 전 내용 ${count}개 항목을 원문과 대조해 확인했나요? 게시하면 ${eventPublished ? "학습자에게 바로 보여요." : "사건이 게시될 때 학습자에게 보여요."}`
          : `게시된 ${count}개 항목을 내리면 학습자 화면에서 바로 사라지고 검수 대기로 돌아가요.`}
      </p>
      <div className="flex gap-2">
        <button type="submit" disabled={pending} className={`${buttonCls} flex-1 bg-primary text-on-primary`}>
          {pending ? "처리 중…" : publish ? "확인했어요, 게시" : "내리기"}
        </button>
        <button type="button" onClick={() => setConfirming(false)} className={`${buttonCls} border border-line`}>
          취소
        </button>
      </div>
    </form>
  );
}
