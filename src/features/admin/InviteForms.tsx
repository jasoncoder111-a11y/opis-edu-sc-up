"use client";
import { useActionState } from "react";
import { addDomain, addInvitation, type InviteFormState } from "./inviteActions";
import { INVITE_ROLES, ROLE_LABEL } from "@/domain/invite";

const inputCls = "min-h-12 w-full rounded-button border border-line bg-surface px-4";
const submitCls =
  "inline-flex min-h-12 w-full items-center justify-center rounded-button bg-primary px-5 font-semibold text-on-primary disabled:opacity-60";

function FormMessage({ state }: { state: InviteFormState }) {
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

/** 초대 추가: 메일 + 역할 */
export function InviteForm() {
  const [state, action, pending] = useActionState<InviteFormState, FormData>(addInvitation, { status: "idle" });
  return (
    <form action={action} className="space-y-3">
      <label className="block space-y-1">
        <span className="text-caption text-ink-sub">초대할 메일</span>
        <input name="email" type="email" required autoComplete="off" inputMode="email" className={inputCls} />
      </label>
      <label className="block space-y-1">
        <span className="text-caption text-ink-sub">역할</span>
        <select name="role" defaultValue="learner" className={inputCls}>
          {INVITE_ROLES.map((r) => (
            <option key={r} value={r}>
              {ROLE_LABEL[r]}
            </option>
          ))}
        </select>
      </label>
      <FormMessage state={state} />
      <button type="submit" disabled={pending} className={submitCls}>
        {pending ? "저장 중…" : "초대 추가"}
      </button>
    </form>
  );
}

/** 허용 도메인 추가 */
export function DomainForm() {
  const [state, action, pending] = useActionState<InviteFormState, FormData>(addDomain, { status: "idle" });
  return (
    <form action={action} className="space-y-3">
      <label className="block space-y-1">
        <span className="text-caption text-ink-sub">허용할 메일 도메인 (예: example.co.kr)</span>
        <input name="domain" type="text" required autoComplete="off" autoCapitalize="none" spellCheck={false} className={inputCls} />
      </label>
      <FormMessage state={state} />
      <button type="submit" disabled={pending} className={submitCls}>
        {pending ? "저장 중…" : "도메인 허용"}
      </button>
    </form>
  );
}
