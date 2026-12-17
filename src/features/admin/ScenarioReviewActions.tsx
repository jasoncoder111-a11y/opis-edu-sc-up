"use client";
import { useActionState, useState } from "react";
import { reviewScenario, type ScenarioReviewState } from "./scenarioActions";
import { REVIEW_ACTION_LABEL, REVIEW_NOTE_MAX, type ReviewAction } from "@/domain/scenarioReview";

const buttonCls = "inline-flex min-h-12 items-center justify-center rounded-button px-5 font-semibold disabled:opacity-60";

const CONFIRM: Record<ReviewAction, string> = {
  publish: "이 시나리오를 게시할까요? 장면·선택지가 함께 게시되고, 같은 사건·직무의 이전 게시본은 내려가요.",
  send_back: "반려 사유를 적어 주세요. 시나리오는 초안으로 돌아가고, 사유는 다음 재생성 때 AI가 읽어요.",
  unpublish: "게시를 내릴까요? 학습자에게서 사라지고 검수 대기로 돌아가요.",
};

/** 검수 동작: 고른 동작을 한 번 더 확인(반려는 사유 필수)한 뒤에만 서버 액션을 부른다 */
export function ScenarioReviewActions({ scenarioId, actions }: { scenarioId: string; actions: ReviewAction[] }) {
  const [state, action, pending] = useActionState<ScenarioReviewState, FormData>(reviewScenario, { status: "idle" });
  const [chosen, setChosen] = useState<ReviewAction | null>(null);

  const message =
    state.status !== "idle" && state.message ? (
      <p
        role={state.status === "error" ? "alert" : "status"}
        className={`text-caption ${state.status === "error" ? "text-red-700 dark:text-danger" : "text-ink-sub"}`}
      >
        {state.message}
      </p>
    ) : null;

  if (!chosen) {
    return (
      <div className="space-y-2">
        {message}
        <div className="flex flex-wrap gap-2">
          {actions.map((a) => (
            <button
              key={a}
              type="button"
              onClick={() => setChosen(a)}
              className={`${buttonCls} ${a === "publish" ? "bg-primary text-on-primary" : "border border-line"}`}
            >
              {REVIEW_ACTION_LABEL[a]}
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
      <input type="hidden" name="id" value={scenarioId} />
      <input type="hidden" name="action" value={chosen} />
      <p className="text-caption">{CONFIRM[chosen]}</p>
      <label className="block space-y-1">
        <span className="text-caption text-ink-sub">{chosen === "send_back" ? "반려 사유 (필수)" : "메모 (선택)"}</span>
        <textarea
          name="note"
          required={chosen === "send_back"}
          maxLength={REVIEW_NOTE_MAX}
          rows={chosen === "send_back" ? 4 : 2}
          className="w-full rounded-button border border-line bg-surface px-3 py-2"
          placeholder={chosen === "send_back" ? "예: 장면 2 선택지 B의 인용 쪽(11쪽)에 해당 내용이 없어요." : undefined}
        />
      </label>
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={pending}
          className={`${buttonCls} flex-1 ${chosen === "publish" ? "bg-primary text-on-primary" : "border border-primary text-primary"}`}
        >
          {pending ? "처리 중…" : `${REVIEW_ACTION_LABEL[chosen]} 확인`}
        </button>
        <button type="button" onClick={() => setChosen(null)} className={`${buttonCls} border border-line`}>
          취소
        </button>
      </div>
    </form>
  );
}
