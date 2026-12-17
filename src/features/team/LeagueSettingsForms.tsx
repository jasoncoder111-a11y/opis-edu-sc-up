"use client";
import { useActionState, useOptimistic, useState, useTransition } from "react";
import { saveDisplayName, setLeagueOptIn, type LeagueFormState } from "./leagueSettingsActions";
import { DISPLAY_NAME_MAX } from "@/domain/gamification/team";

/** 설정: "팀 순위에 내 이름 보이기" (기본 꺼짐). 바로 저장한다 */
export function LeagueOptInToggle({ optedIn }: { optedIn: boolean }) {
  const [on, setOn] = useOptimistic(optedIn);
  const [failed, setFailed] = useState(false);
  const [pending, start] = useTransition();
  const toggle = () =>
    start(async () => {
      const next = !on;
      setOn(next);
      setFailed(false);
      // 성공하면 서버가 화면을 새로 그려 optedIn이 바뀐다. 실패하면 원래 값으로 돌아간다
      if (!(await setLeagueOptIn(next))) setFailed(true);
    });
  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p id="league-toggle-label">팀 순위에 내 이름 보이기</p>
          <p id="league-toggle-desc" className="text-caption text-ink-sub">
            켜면 같은 팀원에게 내 이름과 이번 주 XP가 보여요. 끄면 바로 사라지고, 팀 합계에는 그대로 들어가요.
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-labelledby="league-toggle-label"
          aria-describedby="league-toggle-desc"
          disabled={pending}
          onClick={toggle}
          className="flex min-h-12 min-w-12 shrink-0 items-center justify-center disabled:opacity-60"
        >
          <span
            aria-hidden
            className={`relative h-7 w-12 rounded-chip transition-colors duration-200 ${on ? "bg-primary" : "bg-line"}`}
          >
            <span
              className={`absolute top-1 left-1 h-5 w-5 rounded-full bg-white shadow-card transition-transform duration-200 ease-out ${
                on ? "translate-x-5" : ""
              }`}
            />
          </span>
        </button>
      </div>
      {failed && (
        <p role="alert" className="mt-1 text-caption text-red-700 dark:text-danger">
          저장하지 못했어요. 다시 로그인해 주세요.
        </p>
      )}
    </div>
  );
}

/** 팀에 보일 이름 (이름 보이기를 켰을 때만 팀원에게 보인다) */
export function DisplayNameForm({ displayName }: { displayName: string | null }) {
  const [state, action, pending] = useActionState<LeagueFormState, FormData>(saveDisplayName, { status: "idle" });
  return (
    <form action={action} className="space-y-2">
      <label className="block space-y-1">
        <span className="text-caption text-ink-sub">팀에 보일 이름 (최대 {DISPLAY_NAME_MAX}자)</span>
        <span className="flex gap-2">
          <input
            name="displayName"
            type="text"
            required
            maxLength={DISPLAY_NAME_MAX}
            defaultValue={displayName ?? ""}
            autoComplete="nickname"
            className="min-h-12 min-w-0 flex-1 rounded-button border border-line bg-surface px-4"
          />
          <button
            type="submit"
            disabled={pending}
            className="min-h-12 shrink-0 rounded-button border border-line px-4 font-semibold disabled:opacity-60"
          >
            {pending ? "저장 중…" : "저장"}
          </button>
        </span>
      </label>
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
