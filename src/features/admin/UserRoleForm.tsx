"use client";
import { useActionState } from "react";
import { changeUserRole, type RoleFormState } from "./userRoleActions";
import { INVITE_ROLES, ROLE_LABEL, type InviteRole } from "@/domain/invite";

/** 한 사용자의 역할 고르기 + 변경 */
export function UserRoleForm({ userId, role, name }: { userId: string; role: InviteRole; name: string }) {
  const [state, action, pending] = useActionState<RoleFormState, FormData>(changeUserRole, { status: "idle" });
  return (
    <form action={action} className="space-y-1">
      <input type="hidden" name="userId" value={userId} />
      <div className="flex items-center gap-2">
        {/* key: 저장 뒤 폼이 처음 값으로 되돌아가므로(React 폼 액션), 역할이 바뀌면 새 값으로 다시 그린다 */}
        <select
          key={role}
          name="role"
          defaultValue={role}
          aria-label={`${name} 역할`}
          className="min-h-12 rounded-button border border-line bg-surface px-3"
        >
          {INVITE_ROLES.map((r) => (
            <option key={r} value={r}>
              {ROLE_LABEL[r]}
            </option>
          ))}
        </select>
        <button
          type="submit"
          disabled={pending}
          className="min-h-12 shrink-0 rounded-button border border-line px-4 text-caption disabled:opacity-60"
        >
          {pending ? "저장 중…" : "변경"}
        </button>
      </div>
      {state.status !== "idle" && state.message && (
        <p
          role={state.status === "error" ? "alert" : "status"}
          className={`text-caption ${state.status === "error" ? "text-red-700 dark:text-danger" : "text-ink-sub"}`}
        >
          {state.message}
        </p>
      )}
    </form>
  );
}
