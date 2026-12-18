"use client";
import Link from "next/link";
import { useReducer, useState } from "react";
import type { OpisEvent } from "@/domain/event";
import { isHumanReviewed, type Scenario } from "@/domain/scenario";
import { mascotFor } from "@/domain/mascot";
import { unitBasisNote } from "@/domain/unitInfo";
import { applyCompletion, type CompletionOutcome } from "@/domain/progress";
import { newlyEarnedTiers, type EarnedTier, type TaggedScenario } from "@/domain/gamification/badges";
import { levelUp, type LevelInfo } from "@/domain/gamification/level";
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
import { BadgeToast } from "@/features/gamification/BadgeToast";
import { LevelUpNotice } from "@/features/gamification/LevelUpNotice";
import { takeUnseenTiers } from "@/features/reward/badgeToastSeen";
import { takeUnseenLevel } from "@/features/reward/levelUpSeen";
import { rewardFeedback } from "@/features/reward/feedback";
import type { Provenance } from "@/domain/provenance";
import { Card } from "@/features/ui";
import { LabelWithSource } from "@/features/ui/ProvenanceSheet";
import { RagSheet } from "@/features/rag/RagSheet";
import type { RagEventFiles } from "@/features/rag/ragView";
import { ChoiceExplanation, ChoiceList } from "./ChoiceFeedback";
import { CompletionScreen } from "./CompletionScreen";

export function SimPlayer({
  scenario,
  event,
  badgeScenarios,
  provenance,
  ragEvents,
}: {
  scenario: Scenario;
  event: OpisEvent;
  /** 배지 진척 계산용 시나리오 목록 (/me·도감과 같은 목록) */
  badgeScenarios: TaggedScenario[];
  /** ⓘ 출처 패널 (사람 게시 시나리오만, 예시는 null) */
  provenance: Provenance | null;
  /** AI 조사관 출처 칩이 원문을 찾는 사건 목록 (완료 화면에서만 쓴다) */
  ragEvents: RagEventFiles[];
}) {
  const reviewed = isHumanReviewed(scenario);
  // 진행 중(시작·장면)에는 근거 쪽 목록을 숨기고 완료 화면에서만 보인다 (사후편향 방지)
  const label = (showSources: boolean) => (
    <LabelWithSource
      reviewed={reviewed}
      provenance={provenance}
      rubric="scenario"
      event={event}
      qaStatus={scenario.qaStatus}
      reviewedAt={scenario.reviewedAt}
      showSources={showSources}
    />
  );
  const [state, dispatch] = useReducer((s: SimState, a: SimAction) => simReducer(scenario, s, a), initialSimState);
  const [started, setStarted] = useState(false);
  const [progress, save] = useProgress();
  const basisNote = unitBasisNote(event.unit, progress.plantFocus);
  const [outcome, setOutcome] = useState<CompletionOutcome | null>(null);
  const [earnedBadges, setEarnedBadges] = useState<EarnedTier[]>([]);
  const [newLevel, setNewLevel] = useState<LevelInfo | null>(null);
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
    // 저장 전·후 진도 스냅샷을 비교해 새로 오른 배지 등급만, 이 기기에서 아직 알리지 않은 것만 토스트로
    setEarnedBadges(takeUnseenTiers(newlyEarnedTiers(progress, r.progress, badgeScenarios)));
    // 레벨도 같은 방식: 전·후 XP를 비교해 오른 가장 높은 레벨 하나만, 이 기기에서 아직 알리지 않았을 때만
    setNewLevel(takeUnseenLevel(levelUp(progress.xp, r.progress.xp)));
    rewardFeedback("complete");
    // 보상 순간이 화면 위에서 시작하도록 (결과 보기 버튼은 화면 아래쪽에 있다)
    window.scrollTo({ top: 0 });
  };

  // 배지 토스트의 라이브 영역은 처음부터 DOM에 두고 내용만 나중에 채워야 스크린리더가 읽는다 (T8.2)
  return (
    <>
      <BadgeToast earned={earnedBadges} />
      {renderPhase()}
    </>
  );

  function renderPhase() {
    if (!started) {
      return (
        <div className="space-y-5">
          <TopBar index={-1} total={total} />
          <p className="text-caption text-ink-sub">
            {event.unit} · {event.title}
          </p>
          <h1 className="text-display">{scenario.title}</h1>
          <p>{scenario.summary}</p>
          <Card>
            <p className="text-ink-sub">실제 사건을 보고서 기반으로 재구성했어요. 당시 현장 정보와 다를 수 있어요.</p>
            {/* T3.19·T3.18: 같은 노형이라도 호기마다 다르다는 안내, 학습자 선택에 따라 문구 분기 (05_UXUI 5.6) */}
            {basisNote && <p className="mt-2 text-ink-sub">{basisNote}</p>}
          </Card>
          {label(false)}
          <button
            type="button"
            onClick={() => setStarted(true)}
            className="min-h-12 w-full rounded-button bg-primary font-semibold text-on-primary"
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
          levelUp={newLevel && <LevelUpNotice level={newLevel} />}
          rare={progress.collection[event.id]?.rarity === "rare"}
          mascot={mascotFor({ screen: "sim", phase: "done", rare: progress.collection[event.id]?.rarity === "rare" })}
          card={event}
          causeChain={scenario.causeChain}
          lessons={scenario.lessons}
          label={label(true)}
          ask={<RagSheet eventId={event.id} events={ragEvents} loginNext={`/sim/${encodeURIComponent(scenario.id)}`} />}
        />
      );
    }

    if (!scene) return null;
    return (
      <div className="space-y-4">
        <TopBar index={state.sceneIndex} total={total} />
        <p className="text-caption tabular-nums text-ink-sub">{scene.clockLabel}</p>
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
        <ChoiceList
          choices={scene.choices}
          chosen={state.phase === "feedback" ? (choice ?? null) : null}
          onChoose={(c) => dispatch({ type: "choose", choiceId: c.id })}
        />

        {/* 라이브 영역은 장면 화면 내내 두고, 고른 뒤에 결과 시트를 채운다 (처음부터 있어야 읽힌다) */}
        <div aria-live="polite">
          {state.phase === "feedback" && choice && (
            <section
              className="animate-reward-rise rounded-card border border-line bg-surface p-4 shadow-card"
              style={{ animationDelay: "150ms" }}
            >
              <ChoiceExplanation choice={choice} />
              <div className="mt-2">{label(false)}</div>
              <button
                type="button"
                onClick={finish}
                className="mt-4 min-h-12 w-full rounded-button bg-primary font-semibold text-on-primary"
              >
                {state.sceneIndex >= total - 1 ? "결과 보기" : "다음 →"}
              </button>
            </section>
          )}
        </div>
      </div>
    );
  }
}

function TopBar({ index, total }: { index: number; total: number }) {
  return (
    <div className="flex items-center justify-between">
      <Link href="/" aria-label="닫기" className="flex min-h-12 min-w-12 items-center text-xl">
        ✕
      </Link>
      <div role="img" className="flex gap-1.5" aria-label={`진행 ${Math.max(index + 1, 0)} / ${total}`}>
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
