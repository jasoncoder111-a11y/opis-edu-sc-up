"use client";
import { useActionState, useId, useRef, useState, type ReactNode } from "react";
import { editContent, type ContentEditState } from "./contentEditActions";
import { draftWarnings, EDIT_FIELDS, editInitialText, type EditTable, type EditValue } from "@/domain/contentEdit";
import { EditWarnings } from "./EditWarnings";

const buttonCls = "inline-flex min-h-11 items-center justify-center rounded-button px-4 text-caption font-semibold disabled:opacity-60";

const HINT: Partial<Record<string, string>> = {
  lines: "한 줄에 하나씩 적어 주세요.",
  citations: "한 줄에 하나: \"조사보고서 12쪽\" 또는 \"등급평가 3쪽 · 절 이름\"",
  page: "숫자만. 비우면 쪽 없음.",
  optionalText: "비우면 빈 칸으로 저장돼요.",
};

/**
 * 검수 화면의 고칠 수 있는 한 칸 (T6.3). 보기 → [고치기] → 입력·경고(입력할 때마다 다시 계산) → 저장.
 * 게시 중인 항목은 저장 전에 한 번 더 확인한다(저장하면 학습자에게 바로 반영). 게시 상태는 바꾸지 않는다.
 */
export function EditableField({
  table,
  id,
  column,
  value,
  published,
  children,
}: {
  table: EditTable;
  id: string;
  column: string;
  value: EditValue;
  published: boolean;
  /** 보기 모드에 보일 내용 (서버에서 그린 것) */
  children: ReactNode;
}) {
  const field = (EDIT_FIELDS[table] as Record<string, { label: string; kind: "text" | "optionalText" | "lines" | "page" | "citations" }>)[column];
  const initial = editInitialText(field.kind, value);
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(initial);
  const [confirming, setConfirming] = useState(false);
  const openRef = useRef<HTMLButtonElement>(null);
  const inputId = useId();
  const hintId = useId();

  const close = () => {
    setEditing(false);
    setConfirming(false);
    requestAnimationFrame(() => openRef.current?.focus());
  };

  const [state, formAction, pending] = useActionState<ContentEditState, FormData>(async (prev, form) => {
    const r = await editContent(prev, form);
    if (r.status === "done") close();
    return r;
  }, { status: "idle" });

  const message =
    state.status !== "idle" && state.message ? (
      <p role={state.status === "error" ? "alert" : "status"} className={`mt-1 text-caption ${state.status === "error" ? "text-red-700 dark:text-danger" : "text-ink-sub"}`}>
        {state.message}
      </p>
    ) : null;

  if (!editing) {
    return (
      <div className="group flex items-start gap-2">
        <div className="min-w-0 flex-1">
          {children}
          {message}
        </div>
        <button
          ref={openRef}
          type="button"
          onClick={() => {
            setText(initial);
            setEditing(true);
          }}
          className={`${buttonCls} shrink-0 border border-line text-ink-sub hover:border-primary hover:text-primary`}
        >
          고치기<span className="sr-only">: {field.label}</span>
        </button>
      </div>
    );
  }

  const multiline = field.kind !== "page";
  const warnings = draftWarnings(table, column, text);
  return (
    <form
      action={formAction}
      onSubmit={(e) => {
        if (published && !confirming) {
          e.preventDefault();
          setConfirming(true);
        }
      }}
      className="space-y-2 rounded-card border border-primary/40 bg-bg p-3"
    >
      <input type="hidden" name="table" value={table} />
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="column" value={column} />
      <label htmlFor={inputId} className="block text-caption font-semibold">
        {field.label}
      </label>
      {multiline ? (
        <textarea
          id={inputId}
          name="value"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setConfirming(false);
          }}
          rows={Math.min(10, Math.max(3, text.split("\n").length + 1))}
          aria-describedby={HINT[field.kind] ? hintId : undefined}
          autoFocus
          className="w-full rounded-button border border-line bg-surface px-3 py-2"
        />
      ) : (
        <input
          id={inputId}
          name="value"
          inputMode="numeric"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setConfirming(false);
          }}
          aria-describedby={hintId}
          autoFocus
          className="min-h-11 w-24 rounded-button border border-line bg-surface px-3"
        />
      )}
      {HINT[field.kind] && (
        <p id={hintId} className="text-caption text-ink-sub">
          {HINT[field.kind]}
        </p>
      )}
      <div aria-live="polite">
        <EditWarnings warnings={warnings} label={`${field.label} 경고`} />
      </div>
      {confirming && (
        <p role="alert" className="rounded-button border border-caution bg-caution/15 px-3 py-2 text-caption">
          게시 중 — 저장하면 학습자에게 바로 반영돼요. 한 번 더 누르면 저장해요.
        </p>
      )}
      {message}
      <div className="flex gap-2">
        <button type="submit" disabled={pending} className={`${buttonCls} bg-primary text-on-primary`}>
          {pending ? "저장 중…" : confirming ? "그래도 저장" : "저장"}
        </button>
        <button type="button" onClick={close} className={`${buttonCls} border border-line`}>
          취소
        </button>
      </div>
    </form>
  );
}
