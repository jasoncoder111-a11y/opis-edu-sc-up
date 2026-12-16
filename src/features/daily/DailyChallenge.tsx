"use client";
import Link from "next/link";
import { useState } from "react";
import {
  dailyStatus,
  isCorrectAnswer,
  resolveDailyCard,
  weeklyProgress,
  weeklyTheme,
  type DailyCard,
} from "@/domain/gamification/daily";
import { xpForDailyTotal } from "@/domain/gamification/xp";
import { mascotFor } from "@/domain/mascot";
import { applyDailyAnswer, type DailyOutcome } from "@/domain/progress";
import { isHumanReviewed, type Scenario } from "@/domain/scenario";
import { MascotSlot } from "@/features/mascot/Woongzzi";
import { useProgress } from "@/features/progress/useProgress";
import { rewardFeedback } from "@/features/reward/feedback";
import { ChoiceExplanation, ChoiceList } from "@/features/sim/ChoiceFeedback";
import { XpGain } from "@/features/sim/CompletionScreen";
import { Card, ContentLabel } from "@/features/ui";
import { useDailyPlan, useSeoulToday } from "./today";

type Response = string | string[];

const KIND_LABEL: Record<DailyCard["kind"], string> = {
  scene: "장면 판단 다시 보기",
  memory: "기억 카드 · 지난번 놓친 장면",
  chain: "원인 사슬 순서 맞추기",
  lesson: "어떤 교훈?",
};

function newSeed(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;
}

/** /daily: 오늘의 카드 3장을 차례로 풀고 완료 화면을 보여준다 (집중 모드) */
export function DailyChallenge({
  scenarios,
  eventTitles,
  eventUnits,
}: {
  scenarios: Scenario[];
  eventTitles: Record<string, string>;
  /** 사건 id → 호기 (노형·발전소 선택에 따른 장면 카드 재정렬, T3.18) */
  eventUnits: Record<string, string>;
}) {
  const [progress, save] = useProgress();
  const today = useSeoulToday();
  const plan = useDailyPlan(today, progress, scenarios, eventUnits);
  /** 방금 답해 해설을 보고 있는 카드 */
  const [viewing, setViewing] = useState<{ id: string; response: Response | null } | null>(null);
  const [outcome, setOutcome] = useState<DailyOutcome | null>(null);
  const [showResult, setShowResult] = useState(false);

  if (!today) {
    return (
      <Card>
        <p className="text-ink-sub">오늘의 카드를 준비하는 중…</p>
      </Card>
    );
  }

  const status = dailyStatus(progress.challenge, today, plan);
  const answers = progress.challenge.day?.date === today ? progress.challenge.day.answers : {};
  const currentId = viewing?.id ?? status.cardIds.find((id) => !(id in answers)) ?? null;
  const index = currentId ? status.cardIds.indexOf(currentId) : status.total;

  if (status.total === 0) {
    return (
      <div className="space-y-5">
        <TopBar index={0} total={0} />
        <h1 className="text-display">오늘의 3분 도전</h1>
        <Card>
          <p>오늘은 준비된 카드가 없어요.</p>
          <p className="mt-1 text-ink-sub">시나리오가 게시되면 장면·원인 사슬 카드가 채워져요.</p>
        </Card>
        <HomeButton />
      </div>
    );
  }

  if (!currentId || (showResult && !viewing)) {
    return (
      <DoneScreen
        total={status.total}
        outcome={outcome}
        streak={progress.streak.current}
        week={weeklyProgress(progress.challenge, today)}
      />
    );
  }

  const card = resolveDailyCard(currentId, { scenarios, notes: progress.notes });
  const isLast = index >= status.total - 1;

  const answer = (c: DailyCard | null, response: Response | null) => {
    const correct = c && response !== null ? isCorrectAnswer(c, response) : false;
    const r = applyDailyAnswer(progress, {
      date: today,
      planIds: status.cardIds,
      cardId: currentId,
      correct,
      causeTags: c?.causeTags ?? [],
      reviewNoteId: c?.kind === "memory" ? `${c.scenarioId}:${c.scene.id}` : undefined,
      newSeed: newSeed(),
    });
    save(r.progress);
    if (r.completedNow) setOutcome(r);
    setViewing({ id: currentId, response });
  };

  const next = () => {
    setViewing(null);
    if (isLast) {
      setShowResult(true);
      rewardFeedback("complete");
    }
    window.scrollTo({ top: 0 });
  };

  const answered = viewing?.id === currentId;
  const nextLabel = isLast ? "결과 보기" : "다음 →";

  return (
    <div className="space-y-4">
      <TopBar index={index} total={status.total} />
      {card ? (
        <CardView
          key={card.id}
          card={card}
          eventTitle={eventTitles[card.eventId]}
          reviewed={isHumanReviewed(scenarios.find((s) => s.id === card.scenarioId)!)}
          themeTag={weeklyTheme(today).tag}
          themeLabel={weeklyTheme(today).label}
          response={answered ? viewing.response : null}
          onAnswer={(resp) => answer(card, resp)}
          nextLabel={nextLabel}
          onNext={next}
        />
      ) : (
        <Card>
          <h1 className="font-semibold">이 카드는 지금 볼 수 없어요</h1>
          <p className="mt-1 text-ink-sub">콘텐츠가 바뀌어 불러오지 못했어요. 다음 카드로 넘어가요.</p>
          <button
            type="button"
            onClick={() => (answered ? next() : answer(null, null))}
            className="mt-4 min-h-12 w-full rounded-button bg-primary font-semibold text-on-primary"
          >
            {answered ? nextLabel : "넘어가기"}
          </button>
        </Card>
      )}
    </div>
  );
}

function CardView({
  card,
  eventTitle,
  reviewed,
  themeTag,
  themeLabel,
  response,
  onAnswer,
  nextLabel,
  onNext,
}: {
  card: DailyCard;
  eventTitle: string | undefined;
  reviewed: boolean;
  themeTag: string;
  themeLabel: string;
  response: Response | null;
  onAnswer: (r: Response) => void;
  nextLabel: string;
  onNext: () => void;
}) {
  const themed = card.causeTags.some((t) => t === themeTag);
  return (
    <>
      <div>
        <p className="text-caption text-ink-sub">
          {KIND_LABEL[card.kind]}
          {themed && <span className="ml-2 rounded-chip bg-primary-soft px-2 py-0.5 text-primary">이번 주 테마 · {themeLabel}</span>}
        </p>
        <p className="mt-1 text-caption text-ink-sub">{eventTitle ?? card.scenarioTitle}</p>
      </div>
      {card.kind === "scene" || card.kind === "memory" ? (
        <SceneCard card={card} response={typeof response === "string" ? response : null} onAnswer={onAnswer} />
      ) : card.kind === "chain" ? (
        <ChainCard card={card} response={Array.isArray(response) ? response : null} onAnswer={onAnswer} />
      ) : (
        <LessonCard card={card} response={typeof response === "string" ? response : null} onAnswer={onAnswer} />
      )}
      {response !== null ? (
        <div className="space-y-3">
          {card.kind === "memory" && card.noteBody && (
            <Card>
              <p className="text-caption text-ink-sub">📝 내 노트</p>
              <p className="mt-1">{card.noteBody}</p>
            </Card>
          )}
          <ContentLabel reviewed={reviewed} />
          <button
            type="button"
            onClick={onNext}
            className="min-h-12 w-full rounded-button bg-primary font-semibold text-on-primary"
          >
            {nextLabel}
          </button>
        </div>
      ) : (
        <ContentLabel reviewed={reviewed} />
      )}
    </>
  );
}

function SceneCard({
  card,
  response,
  onAnswer,
}: {
  card: Extract<DailyCard, { kind: "scene" | "memory" }>;
  response: string | null;
  onAnswer: (r: Response) => void;
}) {
  const { scene } = card;
  const chosen = card.choices.find((c) => c.id === response) ?? null;
  return (
    <>
      <p className="text-caption tabular-nums text-ink-sub">{scene.clockLabel}</p>
      <p className="text-title">{scene.narrative}</p>
      {scene.visibleInfo.length > 0 && (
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
      )}
      <h1 className="pt-2 font-semibold">{scene.question}</h1>
      <ChoiceList choices={card.choices} chosen={chosen} onChoose={(c) => onAnswer(c.id)} />
      {chosen && (
        <section
          aria-live="polite"
          className="animate-reward-rise rounded-card border border-line bg-surface p-4 shadow-card"
          style={{ animationDelay: "150ms" }}
        >
          <ChoiceExplanation choice={chosen} />
        </section>
      )}
    </>
  );
}

/** 원인 사슬: 일이 벌어진 순서대로 항목을 눌러 쌓는다 (끌기 없이 탭만, 다시 누르면 빠진다) */
function ChainCard({
  card,
  response,
  onAnswer,
}: {
  card: Extract<DailyCard, { kind: "chain" }>;
  response: string[] | null;
  onAnswer: (r: Response) => void;
}) {
  const [order, setOrder] = useState<string[]>([]);
  const picked = response ?? order;
  const toggle = (item: string) =>
    setOrder((o) => (o.includes(item) ? o.filter((x) => x !== item) : [...o, item]));

  if (response) {
    const correct = isCorrectAnswer(card, response);
    return (
      <>
        <h1 className="font-semibold">일이 벌어진 순서는 이랬어요</h1>
        <section aria-live="polite" className="animate-reward-rise space-y-3">
          <p className={`border-l-2 pl-3 ${correct ? "border-xp" : "border-line"}`}>
            {correct ? "✓ 순서를 정확히 짚었어요" : "순서를 함께 짚어 봐요. 앞의 일이 다음 일로 이어졌어요."}
          </p>
          <ol className="space-y-2">
            {card.answer.map((item, i) => {
              const same = response[i] === item;
              return (
                <li
                  key={item}
                  className={`flex gap-3 rounded-button border p-3 ${same ? "border-xp bg-xp/10" : "border-line bg-surface"}`}
                >
                  <span className="font-semibold tabular-nums" aria-hidden>
                    {i + 1}
                  </span>
                  <span className="min-w-0 flex-1">
                    {item}
                    <span className="sr-only">{same ? " (내 순서와 같아요)" : ""}</span>
                  </span>
                  {same && (
                    <span aria-hidden className="text-green-700 dark:text-green-300">
                      ✓
                    </span>
                  )}
                </li>
              );
            })}
          </ol>
        </section>
      </>
    );
  }

  return (
    <>
      <h1 className="font-semibold">일이 벌어진 순서대로 눌러 주세요</h1>
      <p className="text-caption text-ink-sub">다시 누르면 순서에서 빠져요.</p>
      <ul className="space-y-2">
        {card.shuffled.map((item) => {
          const pos = picked.indexOf(item);
          return (
            <li key={item}>
              <button
                type="button"
                aria-pressed={pos >= 0}
                onClick={() => {
                  rewardFeedback("choice");
                  toggle(item);
                }}
                className={`flex min-h-12 w-full items-center gap-3 rounded-button border p-3 text-left transition-colors duration-200 ease-out ${
                  pos >= 0 ? "border-primary bg-primary-soft" : "border-line bg-surface"
                }`}
              >
                <span
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-caption font-semibold tabular-nums ${
                    pos >= 0 ? "bg-primary text-on-primary" : "border border-line text-ink-sub"
                  }`}
                  aria-hidden
                >
                  {pos >= 0 ? pos + 1 : ""}
                </span>
                <span className="min-w-0 flex-1">
                  {item}
                  {pos >= 0 && <span className="sr-only"> ({pos + 1}번째)</span>}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <div className="flex gap-3">
        <button
          type="button"
          onClick={() => setOrder([])}
          disabled={picked.length === 0}
          className="min-h-12 flex-1 rounded-button border border-line bg-surface disabled:opacity-50"
        >
          다시 고르기
        </button>
        <button
          type="button"
          onClick={() => onAnswer(order)}
          disabled={order.length !== card.answer.length}
          className="min-h-12 flex-[2] rounded-button bg-primary font-semibold text-on-primary disabled:opacity-50"
        >
          순서 확인
        </button>
      </div>
    </>
  );
}

function LessonCard({
  card,
  response,
  onAnswer,
}: {
  card: Extract<DailyCard, { kind: "lesson" }>;
  response: string | null;
  onAnswer: (r: Response) => void;
}) {
  return (
    <>
      <h1 className="font-semibold">이 사건에서 나온 교훈은 무엇일까요?</h1>
      <ul className="space-y-2">
        {card.options.map((o, i) => {
          const picked = response === o;
          const isAnswer = response !== null && o === card.answer;
          const tone = picked
            ? isAnswer
              ? "animate-reward-best border-xp bg-xp/10"
              : "border-primary bg-primary-soft"
            : isAnswer
              ? "border-dashed border-xp bg-surface"
              : "border-line bg-surface";
          return (
            <li key={o}>
              <button
                type="button"
                disabled={response !== null}
                onClick={() => {
                  rewardFeedback(o === card.answer ? "choice-best" : "choice");
                  onAnswer(o);
                }}
                className={`min-h-12 w-full rounded-button border p-3 text-left transition-colors duration-200 ease-out ${tone} disabled:cursor-default`}
              >
                {String.fromCharCode(65 + i)}. {o}
                {isAnswer && (
                  <span className="mt-1 block text-caption text-green-700 dark:text-green-300">
                    ✓ 이 사건의 교훈이에요
                  </span>
                )}
                {picked && !isAnswer && (
                  <span className="mt-1 block text-caption text-ink-sub">내 선택 · 다른 사건의 교훈이에요</span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
}

function DoneScreen({
  total,
  outcome,
  streak,
  week,
}: {
  total: number;
  outcome: DailyOutcome | null;
  streak: number;
  week: { label: string; answered: number };
}) {
  return (
    <div className="space-y-5 text-center">
      <TopBar index={total} total={total} />
      <div className="flex items-end justify-center gap-2">
        <p className="animate-reward-pop text-5xl" aria-hidden>
          🌱
        </p>
        <MascotSlot placement={mascotFor({ screen: "daily", phase: "done" })} />
      </div>
      <h1 className="animate-reward-rise text-display" style={{ animationDelay: "80ms" }}>
        오늘의 3분 도전 완료
      </h1>
      {outcome ? (
        <XpGain xp={xpForDailyTotal(total)} />
      ) : (
        <p className="text-ink-sub">오늘 카드 {total}장을 모두 풀었어요 · +{xpForDailyTotal(total)} XP</p>
      )}
      {outcome?.usedRestToken && <p className="text-caption text-ink-sub">휴식권 1개 사용됨</p>}
      <Card className="text-left">
        <p>🔥 연속 {streak}일</p>
        <p className="mt-1 text-caption text-ink-sub">
          이번 주 테마 {week.label} · 이번 주 {week.answered}장면
        </p>
        <p className="mt-2 text-caption text-ink-sub">내일 새 카드가 준비돼요.</p>
      </Card>
      <HomeButton />
    </div>
  );
}

function HomeButton() {
  return (
    <Link
      href="/"
      className="flex min-h-12 w-full items-center justify-center rounded-button bg-primary font-semibold text-on-primary"
    >
      홈으로
    </Link>
  );
}

function TopBar({ index, total }: { index: number; total: number }) {
  return (
    <div className="flex items-center justify-between">
      <Link href="/" aria-label="닫기" className="flex min-h-12 min-w-12 items-center text-xl">
        ✕
      </Link>
      {total > 0 && (
        <div className="flex gap-1.5" aria-label={`진행 ${Math.min(index + 1, total)} / ${total}`} role="img">
          {Array.from({ length: total }, (_, i) => (
            <span
              key={i}
              className={`h-2.5 w-2.5 rounded-full ${i < index ? "bg-primary" : i === index ? "bg-primary ring-2 ring-primary-soft" : "bg-line"}`}
            />
          ))}
        </div>
      )}
    </div>
  );
}
