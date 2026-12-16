"use client";
import { badgeStatuses, toTaggedScenarios } from "@/domain/gamification/badges";
import { DAILY_SIZE, dailyStatus, weeklyProgress } from "@/domain/gamification/daily";
import type { Scenario } from "@/domain/scenario";
import { useProgress } from "@/features/progress/useProgress";
import { ButtonLink, Card, ProgressBar } from "@/features/ui";
import { useDailyPlan, useSeoulToday } from "./today";

/** 홈 "오늘의 3분 도전" 카드: 시작 전 / 진행 중(2/3) / 완료(내일 안내) + 이번 주 테마 */
export function DailyHomeCard({
  scenarios,
  eventUnits,
}: {
  scenarios: Scenario[];
  /** 사건 id → 호기 (/daily와 같은 계획이 나오도록 같은 값을 넘긴다) */
  eventUnits: Record<string, string>;
}) {
  const [progress] = useProgress();
  const today = useSeoulToday();
  const plan = useDailyPlan(today, progress, scenarios, eventUnits);
  if (!today) return <DailyHomeCardSkeleton />;

  const status = dailyStatus(progress.challenge, today, plan);
  const week = weeklyProgress(progress.challenge, today);
  const badge = badgeStatuses(progress, toTaggedScenarios(scenarios)).find((b) => b.badge.causeTag === week.tag);

  return (
    <Card>
      <section aria-labelledby="daily-title">
        <div className="flex items-baseline justify-between gap-3">
          <h2 id="daily-title" className="font-semibold">
            오늘의 3분 도전
          </h2>
          {status.total > 0 && !status.finished && (
            <span className="text-caption text-ink-sub">카드 {status.total}장 · ⏱ 3분</span>
          )}
        </div>

        {status.total === 0 ? (
          <p className="mt-2 text-ink-sub">오늘은 준비된 카드가 없어요. 시나리오가 게시되면 채워져요.</p>
        ) : status.finished ? (
          <div className="mt-2">
            <p className="text-title">✓ 오늘 도전을 마쳤어요</p>
            <p className="mt-1 text-caption text-ink-sub">내일 새 카드가 준비돼요. 오늘은 여기까지면 충분해요.</p>
          </div>
        ) : status.done > 0 ? (
          <div className="mt-2">
            <p className="text-title tabular-nums">
              {status.done} / {status.total} 완료
            </p>
            <ProgressBar
              className="mt-2"
              value={status.done}
              max={status.total}
              fillClass="bg-xp"
              label="오늘의 3분 도전 진행"
              valueText={`${status.total}장 중 ${status.done}장 완료`}
            />
          </div>
        ) : (
          <p className="mt-2">
            장면 판단·원인 사슬·기억 카드 중에서 골랐어요.
            {status.total < DAILY_SIZE && (
              <span className="mt-1 block text-caption text-ink-sub">
                오늘은 {status.total}장이에요. 시나리오가 늘면 {DAILY_SIZE}장이 돼요.
              </span>
            )}
          </p>
        )}

        <div className="mt-3 rounded-button bg-bg px-3 py-2 text-caption">
          <p>
            <span className="text-ink-sub">이번 주 테마</span>{" "}
            <span className="font-semibold">{week.label}</span>
            <span className="text-ink-sub"> · 이번 주 {week.answered}장면</span>
          </p>
          {badge && badge.next && (
            <p className="mt-0.5 text-ink-sub">
              {week.label} 배지 {badge.next.label}까지: 시나리오에서 장면 {badge.toNext}개 더
            </p>
          )}
        </div>

        {status.total > 0 && (
          <div className="mt-3 flex justify-end">
            {status.finished ? (
              <ButtonLink href="/daily" variant="ghost">
                결과 보기
              </ButtonLink>
            ) : (
              <ButtonLink href="/daily">{status.done > 0 ? "이어하기 →" : "도전하기 →"}</ButtonLink>
            )}
          </div>
        )}
      </section>
    </Card>
  );
}

export function DailyHomeCardSkeleton() {
  return (
    <Card>
      <p className="font-semibold">오늘의 3분 도전</p>
      <div className="mt-2 h-16 animate-pulse rounded-button bg-bg" role="status" aria-label="불러오는 중" />
    </Card>
  );
}
