"use client";
import Link from "next/link";
import { useReducer, useState } from "react";
import type { OpisEvent } from "@/domain/event";
import { isHumanReviewed, type Citation, type Scenario } from "@/domain/scenario";
import { applyCompletion, type CompletionOutcome } from "@/domain/progress";
import {
  bestCount,
  currentScene,
  initialSimState,
  lastChoice,
  simReducer,
  type SimAction,
  type SimState,
} from "@/content-types/simulation/engine";
import { localToday, useProgress } from "@/features/progress/useProgress";
import { rewardFeedback } from "@/features/reward/feedback";
import { Card, ContentLabel } from "@/features/ui";
import { CompletionScreen } from "./CompletionScreen";

const DOC_LABEL: Record<Citation["document"], string> = { investigation: "조사보고서", grade: "등급평가" };

function citationText(c: Citation) {
  return [DOC_LABEL[c.document], c.section, c.page ? `p.${c.page}` : null].filter(Boolean).join(" ");
}

export function SimPlayer({ scenario, event }: { scenario: Scenario; event: OpisEvent }) {
  const reviewed = isHumanReviewed(scenario);
  const [state, dispatch] = useReducer(
    (s: SimState, a: SimAction) => simReducer(scenario, s, a),
    initialSimState,
  );
  const [started, setStarted] = useState(false);
  const [progress, save] = useProgress();
  const [outcome, setOutcome] = useState<CompletionOutcome | null>(null);
  const scene = currentScene(scenario, state);
  const choice = lastChoice(scenario, state);
  const total = scenario.scenes.length;

  const finish = () => {
    const last = state.sceneIndex >= total - 1;
    dispatch({ type: "next" });
    if (!last) return;
    // 완료 처리: 마지막 응답까지 포함해 계산
    const answers = state.answers;
    const r = applyCompletion(progress, {
      scenarioId: scenario.id,
      event,
      bestChoices: answers.filter((a) => a.isBest).length,
      mistakes: answers
        .filter((a) => !a.isBest)
        .map((a) => {
          const sc = scenario.scenes.find((s) => s.id === a.sceneId)!;
          const best = sc.choices.find((c) => c.isBest)!;
          return {
            eventId: event.id,
            scenarioId: scenario.id,
            sceneId: sc.id,
            body: `${sc.clockLabel} ${sc.question} → ${best.correctAction}`,
          };
        }),
      today: localToday(),
      now: new Date().toISOString(),
    });
    save(r.progress);
    setOutcome(r);
    rewardFeedback("complete");
    // 보상 순간이 화면 위에서 시작하도록 (결과 보기 버튼은 화면 아래쪽에 있다)
    window.scrollTo({ top: 0 });
  };

  if (!started) {
    return (
      <div className="space-y-5">
        <TopBar index={-1} total={total} />
        <p className="text-caption text-ink-sub">{event.unit} · {event.title}</p>
        <h1 className="text-display">{scenario.title}</h1>
        <p>{scenario.summary}</p>
        <Card>
          <p className="text-ink-sub">
            실제 사건을 보고서 기반으로 재구성했어요. 당시 현장 정보와 다를 수 있어요.
          </p>
        </Card>
        <ContentLabel reviewed={reviewed} />
        <button
          type="button"
          onClick={() => setStarted(true)}
          className="min-h-12 w-full rounded-button bg-primary font-semibold text-white"
        >
          시작하기
        </button>
      </div>
    );
  }

  if (state.phase === "done") {
    return (
      <CompletionScreen
        total={total}
        found={bestCount(state)}
        outcome={outcome}
        rare={progress.collection[event.id]?.rarity === "rare"}
        cardTitle={event.title}
        causeChain={scenario.causeChain}
        lessons={scenario.lessons}
        reviewed={reviewed}
      />
    );
  }

  if (!scene) return null;
  return (
    <div className="space-y-4">
      <TopBar index={state.sceneIndex} total={total} />
      <p className="text-caption text-ink-sub">{scene.clockLabel}</p>
      <p className="text-title">{scene.narrative}</p>
      <div>
        <p className="mb-2 text-caption text-ink-sub">지금 알 수 있는 정보</p>
        <ul className="space-y-2">
          {scene.visibleInfo.map((info) => (
            <li key={info} className="rounded-button border border-line bg-surface px-3 py-2">
              {info}
            </li>
          ))}
        </ul>
      </div>
      <h2 className="pt-2 font-semibold">{scene.question}</h2>
      <ul className="space-y-2">
        {scene.choices.map((c, i) => {
          const feedback = state.phase === "feedback" && choice;
          const chosen = feedback && choice.id === c.id;
          // 최선이 아닌 선택을 했을 때 더 나은 선택을 차분하게 짚어 준다 (빨간색·경고 없이)
          const better = feedback && !choice.isBest && c.isBest;
          const tone = chosen
            ? c.isBest
              ? "animate-reward-best border-xp bg-xp/10"
              : "border-primary bg-primary-soft"
            : better
              ? "border-dashed border-xp bg-surface"
              : "border-line bg-surface";
          return (
            <li key={c.id}>
              <button
                type="button"
                disabled={state.phase !== "question"}
                onClick={() => {
                  rewardFeedback(c.isBest ? "choice-best" : "choice");
                  dispatch({ type: "choose", choiceId: c.id });
                }}
                className={`min-h-12 w-full rounded-button border p-3 text-left transition-colors duration-200 ease-out ${tone} disabled:cursor-default`}
              >
                {String.fromCharCode(65 + i)}. {c.label}
                {chosen && c.isBest && (
                  <span className="mt-1 block text-caption text-green-700 dark:text-green-300">✓ 좋은 판단이에요</span>
                )}
                {chosen && !c.isBest && <span className="mt-1 block text-caption text-ink-sub">내 선택</span>}
                {better && (
                  <span className="mt-1 block text-caption text-green-700 dark:text-green-300">더 나은 선택</span>
                )}
              </button>
            </li>
          );
        })}
      </ul>

      {state.phase === "feedback" && choice && (
        <section
          aria-live="polite"
          className="animate-reward-rise rounded-card border border-line bg-surface p-4 shadow-card"
          style={{ animationDelay: "150ms" }}
        >
          <p className="font-semibold">실제로는…</p>
          {/* 실패를 크게 강조하지 않기 (05_UXUI 7-2): 빨간 글씨 대신 차분한 왼쪽 선 */}
          <p className={`border-l-2 pl-3 ${choice.isBest ? "border-xp" : "border-line"}`}>{choice.outcomeText}</p>
          <dl className="mt-3 space-y-2">
            <div>
              <dt className="text-caption text-ink-sub">💭 당시엔 왜 그럴듯했나</dt>
              <dd>{choice.whyPlausible}</dd>
            </div>
            <div>
              <dt className="text-caption text-amber-700 dark:text-amber-300">🔍 놓친 단서</dt>
              <dd>{choice.missedCues}</dd>
            </div>
            <div className={choice.isBest ? "" : "-mx-2 rounded-button bg-xp/10 px-2 py-1.5"}>
              <dt className="text-caption text-green-700 dark:text-green-300">✅ 이렇게 하면 돼요</dt>
              <dd className={choice.isBest ? "" : "font-semibold"}>{choice.correctAction}</dd>
            </div>
            <div>
              <dt className="text-caption text-ink-sub">📄 근거</dt>
              <dd className="text-caption">{choice.citations.map(citationText).join(" · ")}</dd>
            </div>
          </dl>
          <div className="mt-2"><ContentLabel reviewed={reviewed} /></div>
          <button
            type="button"
            onClick={finish}
            className="mt-4 min-h-12 w-full rounded-button bg-primary font-semibold text-white"
          >
            {state.sceneIndex >= total - 1 ? "결과 보기" : "다음 →"}
          </button>
        </section>
      )}
    </div>
  );
}

function TopBar({ index, total }: { index: number; total: number }) {
  return (
    <div className="flex items-center justify-between">
      <Link href="/" aria-label="닫기" className="flex min-h-12 min-w-12 items-center text-xl">
        ✕
      </Link>
      <div className="flex gap-1.5" aria-label={`진행 ${Math.max(index + 1, 0)} / ${total}`}>
        {Array.from({ length: total }, (_, i) => (
          <span
            key={i}
            className={`h-2.5 w-2.5 rounded-full ${i < index ? "bg-primary" : i === index ? "bg-primary ring-2 ring-primary-soft" : "bg-line"}`}
          />
        ))}
      </div>
    </div>
  );
}
