"use client";
import { useId, useRef, useState, type FormEvent } from "react";
import { markDone } from "@/domain/guide";
import { mascotFor } from "@/domain/mascot";
import { RAG_DAILY_LIMIT, RAG_MAX_QUESTION } from "@/domain/rag";
import { MascotSlot } from "@/features/mascot/Woongzzi";
import { updateGuide } from "@/features/progress/useProgress";
import { ButtonLink } from "@/features/ui";
import { RAG_FALLBACK_MESSAGE, toRagView, type RagEventFiles, type RagView } from "./ragView";

/**
 * 추천 질문 칩 3개 (05_UXUI 5.8). 사건 사실을 지어내지 않도록 어느 사건에나 맞는 질문만 둔다.
 * (문서의 예 "왜 투시경으로 확인했나요?"는 한 사건에만 맞는 질문이라 고정 목록에 넣지 않았다)
 */
export const RAG_SUGGESTIONS = ["이 사건은 어떻게 발견됐나요?", "직접 원인은 무엇이었나요?", "재발 방지 대책은 무엇인가요?"];

/**
 * AI 조사관 바텀시트 (T4.5, 03_PRD F-RAG-01~04, 05_UXUI 5.8). `/api/rag`만 부른다(키는 서버에만).
 * 사건 상세와 시뮬레이션 완료 화면에 둔다. 장면 진행 중에는 두지 않는다: 답변은 보고서 전체(결과 포함)를 근거로 해
 * 그 시점에 알 수 없던 정보가 섞인다 (F-SIM-03 사후편향 방지).
 * 네이티브 <dialog>.showModal(): 포커스 가둠, Esc·배경 탭으로 닫힘, 닫으면 여는 버튼으로 포커스를 돌린다 (ProvenanceSheet와 같은 방식).
 */
export function RagSheet({
  eventId,
  events,
  loginNext,
}: {
  /** 보고 있는 사건의 앱 id(폴더명). 사건 밖이면 null (서버에 보내지 않는다) */
  eventId: string | null;
  /** 출처 칩이 칩의 사건 원문을 찾는 데 쓴다 */
  events: readonly RagEventFiles[];
  /** 로그인 후 돌아올 주소 */
  loginNext: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const inputId = useId();
  const [question, setQuestion] = useState("");
  const [asked, setAsked] = useState<string | null>(null);
  const [view, setView] = useState<RagView | null>(null);
  const [loading, setLoading] = useState(false);
  const [remaining, setRemaining] = useState<number | null>(null);

  const ask = async (raw: string) => {
    const q = raw.trim().slice(0, RAG_MAX_QUESTION);
    if (q === "" || loading) return;
    setQuestion(q);
    setAsked(q);
    setLoading(true);
    setView(null);
    let next: RagView;
    try {
      const res = await fetch("/api/rag", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(eventId ? { question: q, eventId } : { question: q }),
      });
      next = toRagView(res.status, await res.json().catch(() => null), eventId, events);
    } catch {
      next = { kind: "error", message: RAG_FALLBACK_MESSAGE, remaining: null };
    }
    setView(next);
    // 처음 5단계 ④ "AI 조사관에게 한 번 묻기" (09 G3): 답을 받으면(근거 없음 답 포함) 체크. 로그인 안내·한도·장애는 세지 않는다
    if (next.kind === "answer") void updateGuide((g) => markDone(g, "askedAi"));
    if ("remaining" in next && next.remaining !== null) setRemaining(next.remaining);
    setLoading(false);
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void ask(question);
  };

  const limited = view?.kind === "limit" || remaining === 0;

  return (
    <>
      <button
        ref={trigger}
        type="button"
        aria-haspopup="dialog"
        data-guide="rag"
        onClick={() => dialog.current?.showModal()}
        className="flex min-h-12 w-full items-center justify-center gap-2 rounded-button border border-line bg-surface px-4 font-semibold text-primary"
      >
        💬 AI 조사관에게 묻기
      </button>
      <dialog
        ref={dialog}
        aria-labelledby={titleId}
        onClose={() => trigger.current?.focus()}
        onClick={(e) => {
          if (e.target === e.currentTarget) dialog.current?.close(); // 바깥(배경) 탭
        }}
        className="fixed inset-x-0 top-auto bottom-0 m-0 mx-auto max-h-[85dvh] w-full max-w-lg overflow-y-auto rounded-t-card border border-line bg-surface p-0 text-left text-ink backdrop:bg-ink/40"
      >
        <div className="space-y-4 p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 id={titleId} className="text-title">
                AI 조사관
              </h2>
              {/* 05_UXUI 7-1: AI 답변 상단 고정 안내 */}
              <p className="text-caption text-ink-sub">보고서 기반 답변이며 한계가 있어요. 공식 절차서를 우선하세요</p>
              <p className="text-caption text-ink-sub">개인정보는 입력하지 마세요</p>
            </div>
            <button
              type="button"
              onClick={() => dialog.current?.close()}
              aria-label="닫기"
              className="flex min-h-11 min-w-11 items-center justify-center text-xl"
            >
              ✕
            </button>
          </div>

          <ul className="flex flex-wrap gap-2" aria-label="추천 질문">
            {RAG_SUGGESTIONS.map((s) => (
              <li key={s}>
                <button
                  type="button"
                  disabled={loading || limited}
                  onClick={() => void ask(s)}
                  className="inline-flex min-h-11 items-center rounded-chip border border-line px-3 text-caption disabled:opacity-50"
                >
                  {s}
                </button>
              </li>
            ))}
          </ul>

          <form onSubmit={onSubmit} className="space-y-1">
            <label htmlFor={inputId} className="text-caption text-ink-sub">
              질문
            </label>
            <div className="flex gap-2">
              <input
                id={inputId}
                type="text"
                value={question}
                maxLength={RAG_MAX_QUESTION}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="보고서에 대해 물어보세요"
                className="min-h-12 min-w-0 flex-1 rounded-button border border-line bg-bg px-3"
              />
              <button
                type="submit"
                disabled={loading || limited || question.trim() === ""}
                className="min-h-12 shrink-0 rounded-button bg-primary px-4 font-semibold text-on-primary disabled:opacity-50"
              >
                묻기
              </button>
            </div>
            <p className="text-caption text-ink-sub">
              {remaining === null ? `하루 ${RAG_DAILY_LIMIT}회까지 물어볼 수 있어요` : `오늘 ${remaining}회 남음`} · 질문은
              외부 AI 서비스로 보내져요
            </p>
          </form>

          <section aria-live="polite" aria-busy={loading} className="space-y-3">
            {asked && (loading || view) && <p className="font-semibold">Q. {asked}</p>}
            {loading && <p className="text-ink-sub">보고서에서 근거를 찾는 중…</p>}
            {view && <RagResult view={view} loginNext={loginNext} />}
          </section>
        </div>
      </dialog>
    </>
  );
}

function RagResult({ view, loginNext }: { view: RagView; loginNext: string }) {
  if (view.kind === "login") {
    return (
      <div>
        <p className="mb-3 text-ink-sub">{view.message}</p>
        <ButtonLink href={`/login?next=${encodeURIComponent(loginNext)}`}>로그인</ButtonLink>
      </div>
    );
  }
  // 하루 한도 안내에만 웅찌(에너지 충전). AI 답변 옆에는 두지 않는다 (웅찌가 답하는 것처럼 보이지 않게, 10_ 4.5절)
  if (view.kind === "limit") {
    return (
      <div className="flex items-center gap-3">
        <MascotSlot placement={mascotFor({ screen: "rag", view: "limit" })} />
        <p className="text-ink-sub">{view.message}</p>
      </div>
    );
  }
  if (view.kind !== "answer") return <p className="text-ink-sub">{view.message}</p>;
  if (view.notFound) {
    return (
      <div className="space-y-1">
        <p className="font-semibold">보고서에서 확인되지 않음</p>
        <p className="text-caption text-ink-sub">수집된 보고서에서 이 질문의 근거를 찾지 못했어요. 질문을 바꿔 다시 물어봐 주세요.</p>
      </div>
    );
  }
  return (
    <div className="space-y-3">
      <ul className="space-y-2">
        {view.sentences.map((s, i) => (
          <li key={i}>
            {s.text}{" "}
            {s.chips.map((c) =>
              c.href ? (
                <a
                  key={c.key}
                  href={c.href}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={`출처 원문 보기: ${c.text}`}
                  className="mr-1 inline-flex min-h-11 items-center rounded-chip border border-line px-2.5 align-middle text-caption text-primary"
                >
                  📄 {c.text}
                </a>
              ) : (
                <span key={c.key} className="mr-1 inline-flex min-h-11 items-center px-1 align-middle text-caption text-ink-sub">
                  [{c.text}]
                </span>
              ),
            )}
          </li>
        ))}
      </ul>
      {view.keywordOnly && (
        <p className="text-caption text-ink-sub">이번 답은 키워드 검색만으로 근거를 찾았어요. 출처 쪽을 꼭 확인해 주세요.</p>
      )}
      {/* 05_UXUI 7-1: AI 답변 라벨 (예시 콘텐츠 라벨과 다르다) */}
      <p className="text-caption text-ink-sub">🤖 AI 답변 · 미검수 · 보고서 근거만 사용 (KINS OPIS 공개 보고서)</p>
    </div>
  );
}
