"use client";
import { useId, useRef, useState, type FormEvent } from "react";
import { isReportSettled, REPORT_REASON_MAX, reportMessage, type ReportOutcome } from "@/domain/contentReport";
import { reportScene } from "./reportActions";

/**
 * 결과 시트의 작은 회색 신고 링크와 입력 시트 (T3.7, 05_UXUI 5.4). 글은 선택이다.
 * 네이티브 <dialog>: 포커스 가둠, Esc·배경 탭으로 닫힘, 닫으면 링크로 포커스를 돌린다 (ProvenanceSheet와 같은 방식).
 */
export function ReportSheet({ sceneId }: { sceneId: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const pressedBackdrop = useRef(false); // 글을 끌어 선택하다 배경에서 놓아도 닫히지 않게, 누른 곳도 본다
  const titleId = useId();
  const reasonId = useId();
  const hintId = useId();
  const [reason, setReason] = useState("");
  const [sending, setSending] = useState(false);
  const [outcome, setOutcome] = useState<ReportOutcome | null>(null);
  const settled = outcome !== null && isReportSettled(outcome);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (sending) return;
    setSending(true);
    setOutcome(null);
    let next: ReportOutcome;
    try {
      next = await reportScene(sceneId, reason);
    } catch {
      next = "failed"; // 연결 끊김, 새 배포로 서버 함수가 바뀐 경우
    }
    setOutcome(next);
    setSending(false);
  };

  return (
    <>
      <button
        ref={trigger}
        type="button"
        aria-haspopup="dialog"
        onClick={() => dialog.current?.showModal()}
        className="mx-auto mt-1 flex min-h-11 items-center px-3 text-caption text-ink-sub underline underline-offset-2"
      >
        이 문제 이상해요
      </button>
      <dialog
        ref={dialog}
        aria-labelledby={titleId}
        onClose={() => trigger.current?.focus()}
        onPointerDown={(e) => {
          pressedBackdrop.current = e.target === e.currentTarget;
        }}
        onClick={(e) => {
          if (pressedBackdrop.current && e.target === e.currentTarget) dialog.current?.close(); // 바깥(배경) 탭
        }}
        className="fixed inset-x-0 top-auto bottom-0 m-0 mx-auto max-h-[85dvh] w-full max-w-lg overflow-y-auto rounded-t-card border border-line bg-surface p-0 text-left text-ink backdrop:bg-ink/40"
      >
        <div className="space-y-4 p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          <div className="flex items-start justify-between gap-3">
            <h2 id={titleId} className="text-title">
              이 문제 이상해요
            </h2>
            <button
              type="button"
              onClick={() => dialog.current?.close()}
              aria-label="닫기"
              className="flex min-h-11 min-w-11 items-center justify-center text-xl"
            >
              ✕
            </button>
          </div>
          {!settled && (
            <form onSubmit={onSubmit} className="space-y-3">
              <label htmlFor={reasonId} className="block">
                어떤 점이 이상했나요? (선택)
              </label>
              <textarea
                id={reasonId}
                aria-describedby={hintId}
                rows={4}
                value={reason}
                maxLength={REPORT_REASON_MAX}
                onChange={(e) => setReason(e.target.value)}
                className="w-full rounded-button border border-line bg-bg p-3"
              />
              <p id={hintId} className="text-caption text-ink-sub">
                {REPORT_REASON_MAX}자까지 쓸 수 있어요. 이름·연락처 같은 개인정보는 쓰지 마세요.
              </p>
              <button
                type="submit"
                disabled={sending}
                className="min-h-12 w-full rounded-button bg-primary font-semibold text-on-primary disabled:opacity-60"
              >
                {sending ? "보내는 중…" : "보내기"}
              </button>
            </form>
          )}
          <p role="status">{outcome && reportMessage(outcome)}</p>
          {settled && (
            <button
              type="button"
              autoFocus
              onClick={() => dialog.current?.close()}
              className="min-h-12 w-full rounded-button border border-line font-semibold"
            >
              이어서 학습하기
            </button>
          )}
        </div>
      </dialog>
    </>
  );
}
