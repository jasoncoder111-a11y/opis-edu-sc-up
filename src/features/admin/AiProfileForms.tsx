"use client";
import { useActionState, useState } from "react";
import { saveAiProfile, setAiProfileEnabled, type AiProfileFormState } from "./aiProfileActions";
import { AI_PURPOSES, DEFAULT_PRIORITY, PROVIDER_LABEL, PROVIDER_TYPES, PURPOSE_LABEL, type AiProfile } from "@/domain/aiProfile";

const inputCls = "min-h-12 w-full rounded-button border border-line bg-surface px-4";
const submitCls =
  "inline-flex min-h-12 items-center justify-center rounded-button bg-primary px-5 font-semibold text-on-primary disabled:opacity-60";
const smallBtnCls = "min-h-12 shrink-0 rounded-button border border-line px-4 text-caption disabled:opacity-60";

function FormMessage({ state }: { state: AiProfileFormState }) {
  if (state.status === "idle" || !state.message) return null;
  return (
    <p role={state.status === "error" ? "alert" : "status"} className={`text-caption ${state.status === "error" ? "text-red-700 dark:text-danger" : "text-ink-sub"}`}>
      {state.message}
    </p>
  );
}

/**
 * 프로필 추가·고치기 폼. API 키는 쓰기 전용(password 입력, 값을 미리 채우지 않음): 비워 두면 기존 키 그대로.
 * profile이 없으면 새 프로필.
 */
export function AiProfileForm({ profile }: { profile?: AiProfile }) {
  const [state, action, pending] = useActionState<AiProfileFormState, FormData>(saveAiProfile, { status: "idle" });
  const p = profile;
  const uid = p?.id ?? "new";
  return (
    <form action={action} className="space-y-3">
      {p && <input type="hidden" name="id" value={p.id} />}
      <div className="grid gap-3 md:grid-cols-2">
        <label className="block space-y-1">
          <span className="text-caption text-ink-sub">이름</span>
          <input name="name" required maxLength={60} defaultValue={p?.name} autoComplete="off" className={inputCls} />
        </label>
        <label className="block space-y-1">
          <span className="text-caption text-ink-sub">유형</span>
          <select name="providerType" defaultValue={p?.providerType ?? "external"} className={inputCls}>
            {PROVIDER_TYPES.map((t) => (
              <option key={t} value={t}>
                {PROVIDER_LABEL[t]}
              </option>
            ))}
          </select>
        </label>
        <label className="block space-y-1">
          <span className="text-caption text-ink-sub">Base URL (OpenAI 호환)</span>
          <input
            name="baseUrl"
            type="url"
            required
            defaultValue={p?.baseUrl ?? "https://openrouter.ai/api/v1"}
            autoComplete="off"
            spellCheck={false}
            className={inputCls}
          />
        </label>
        <label className="block space-y-1">
          <span className="text-caption text-ink-sub">모델명</span>
          <input name="model" required defaultValue={p?.model} autoComplete="off" spellCheck={false} className={inputCls} />
        </label>
        <label className="block space-y-1">
          <span className="text-caption text-ink-sub">
            API 키 {p?.hasKey ? "(설정됨 · 비워 두면 그대로)" : "(없음 · 사내망은 비워도 돼요)"}
          </span>
          <input name="apiKey" type="password" autoComplete="new-password" spellCheck={false} className={inputCls} />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block space-y-1">
            <span className="text-caption text-ink-sub">우선순위 (작을수록 먼저)</span>
            <input
              name="priority"
              type="number"
              min={0}
              max={1000}
              defaultValue={p?.priority ?? DEFAULT_PRIORITY}
              className={inputCls}
            />
          </label>
          <label className="block space-y-1">
            <span className="text-caption text-ink-sub">일일 한도 (선택)</span>
            <input name="dailyLimit" type="number" min={1} defaultValue={p?.dailyLimit ?? ""} className={inputCls} />
          </label>
        </div>
      </div>
      <fieldset className="space-y-1">
        <legend className="text-caption text-ink-sub">용도</legend>
        <div className="flex flex-wrap gap-2">
          {AI_PURPOSES.map((purpose) => (
            <label key={purpose} htmlFor={`${uid}-${purpose}`} className="flex min-h-12 items-center gap-2 rounded-button border border-line px-3">
              <input
                id={`${uid}-${purpose}`}
                type="checkbox"
                name="purpose"
                value={purpose}
                defaultChecked={p?.purposes.includes(purpose)}
              />
              <span>
                {PURPOSE_LABEL[purpose]} <span className="text-caption text-ink-sub">{purpose}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <label className="flex min-h-12 items-center gap-2">
        <input type="checkbox" name="enabled" defaultChecked={p ? p.enabled : true} />
        <span>사용</span>
      </label>
      <FormMessage state={state} />
      <button type="submit" disabled={pending} className={submitCls}>
        {pending ? "저장 중…" : p ? "저장" : "프로필 추가"}
      </button>
    </form>
  );
}

/** 켜기·끄기 한 번 누르기 */
export function AiProfileToggle({ id, enabled, name }: { id: string; enabled: boolean; name: string }) {
  const [state, action, pending] = useActionState<AiProfileFormState, FormData>(setAiProfileEnabled, { status: "idle" });
  return (
    <form action={action} className="space-y-1">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="enabled" value={String(!enabled)} />
      <button type="submit" disabled={pending} aria-label={`${name} ${enabled ? "끄기" : "켜기"}`} className={smallBtnCls}>
        {pending ? "바꾸는 중…" : enabled ? "끄기" : "켜기"}
      </button>
      <FormMessage state={state} />
    </form>
  );
}

type TestState =
  | { status: "idle" | "running" }
  | { status: "ok"; latencyMs: number }
  | { status: "error"; message: string };

/** [연결 테스트]: 서버 라우트 /api/ai/test가 저장된 키로 짧은 요청을 보낸다. 브라우저는 결과(성공·지연·오류)만 받는다 */
export function AiConnectionTestButton({ id, name }: { id: string; name: string }) {
  const [state, setState] = useState<TestState>({ status: "idle" });
  async function run() {
    setState({ status: "running" });
    try {
      const res = await fetch("/api/ai/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profileId: id }),
      });
      const r = (await res.json()) as { ok?: boolean; latencyMs?: number; message?: string; code?: string };
      if (r.ok && typeof r.latencyMs === "number") setState({ status: "ok", latencyMs: r.latencyMs });
      else setState({ status: "error", message: `${r.message ?? "실패"}${r.code ? ` (${r.code})` : ""}` });
    } catch {
      setState({ status: "error", message: "서버에 닿지 못했어요" });
    }
  }
  return (
    <div className="space-y-1">
      <button type="button" onClick={run} disabled={state.status === "running"} aria-label={`${name} 연결 테스트`} className={smallBtnCls}>
        {state.status === "running" ? "테스트 중…" : "연결 테스트"}
      </button>
      <p role="status" className={`text-caption ${state.status === "error" ? "text-red-700 dark:text-danger" : "text-ink-sub"}`}>
        {state.status === "ok" && `연결됨 · ${state.latencyMs}ms`}
        {state.status === "error" && `연결 실패 · ${state.message}`}
      </p>
    </div>
  );
}
