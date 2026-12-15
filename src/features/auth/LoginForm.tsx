"use client";
import { useActionState } from "react";
import { sendLoginLink, type LoginState } from "@/app/login/actions";

export function LoginForm({ next }: { next?: string }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(sendLoginLink, { status: "idle" });
  if (state.status === "sent") {
    return (
      <p role="status" className="text-ink">
        초대받은 메일이라면 로그인 링크가 곧 도착해요. 메일함에서 링크를 눌러 주세요.
      </p>
    );
  }
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="next" value={next ?? "/"} />
      <label className="block space-y-1">
        <span className="text-caption text-ink-sub">개인 메일</span>
        <input
          name="email"
          type="email"
          required
          autoComplete="email"
          inputMode="email"
          className="min-h-12 w-full rounded-button border border-line bg-surface px-4"
        />
      </label>
      {state.status === "error" && (
        <p role="alert" className="text-caption text-danger">
          {state.message}
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        className="inline-flex min-h-12 w-full items-center justify-center rounded-button bg-primary px-5 font-semibold text-on-primary disabled:opacity-60"
      >
        {pending ? "보내는 중…" : "로그인 링크 받기"}
      </button>
    </form>
  );
}
