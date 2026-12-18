"use client";
import { formatOpenDay, seasonProgress, weeklyBoss } from "@/domain/gamification/season";
import { isHumanReviewed, type Scenario } from "@/domain/scenario";
import { useSeoulToday } from "@/features/daily/today";
import { useProgress } from "@/features/progress/useProgress";
import { ButtonLink, Card, ContentLabel, ProgressBar } from "@/features/ui";

/**
 * 홈 시즌 진행바(T5.4) + 이번 주 보스 시나리오(T5.5). 05_UXUI 5.2·6절.
 * 시즌은 퍼플(rare), 종료 D-3부터만 카운트다운. 보스는 여는 날 전 잠금 + 오픈일, 추가 보상 없음.
 */
export function SeasonBar({
  scenarios,
  bossPool,
}: {
  /** 학습자가 지금 풀 수 있는 시나리오 (시즌 목표의 사건 수) */
  scenarios: Scenario[];
  /** 보스 후보: 게시 시나리오 (로컬 모드는 예시) */
  bossPool: Scenario[];
}) {
  const [progress] = useProgress();
  const today = useSeoulToday();
  if (!today) return <SeasonBarSkeleton />;

  const season = seasonProgress({
    today,
    collection: progress.collection,
    eventIds: scenarios.map((s) => s.eventId),
  });
  if (!season) return null;
  const boss = weeklyBoss({
    today,
    pool: bossPool,
    collection: progress.collection,
    completedScenarios: progress.completedScenarios,
  });

  return (
    <Card>
      <section aria-labelledby="season-title">
        <div className="flex items-baseline justify-between gap-3">
          <h2 id="season-title" className="font-semibold">
            {season.season.label}
          </h2>
          {season.countdown && <span className="rounded-chip bg-rare/15 px-2 text-caption font-semibold text-purple-700 dark:text-purple-300">{season.countdown}</span>}
        </div>
        {season.goal > 0 ? (
          <>
            <div className="mt-2 flex items-center gap-3">
              <ProgressBar
                value={season.done}
                max={season.goal}
                fillClass="bg-rare"
                label="시즌 진행"
                valueText={`사건 ${season.goal}개 중 ${season.done}개`}
              />
              <span className="shrink-0 text-caption tabular-nums">
                {season.done}/{season.goal} 사건
              </span>
            </div>
            <p className="mt-1 text-caption text-ink-sub">이번 시즌에 새로 모은 사건 카드</p>
          </>
        ) : (
          <p className="mt-1 text-caption text-ink-sub">
            이번 시즌에 새로 모을 사건 카드가 아직 없어요. 시나리오가 게시되면 채워져요.
          </p>
        )}
      </section>

      {boss && (
        <section aria-labelledby="boss-title" className="mt-4 border-t border-line pt-3">
          <h2 id="boss-title" className="font-semibold">
            이번 주 보스 시나리오{boss.locked && <span aria-hidden="true"> 🔒</span>}
          </h2>
          {boss.locked ? (
            <p className="mt-1">
              <span className="sr-only">잠겨 있어요. </span>
              {formatOpenDay(boss.week.opensOn)}에 열려요
            </p>
          ) : (
            <>
              <p className="mt-1 text-title">{boss.scenario.title}</p>
              <ContentLabel reviewed={isHumanReviewed(boss.scenario)} />
              {boss.completed && <p className="mt-1 text-caption text-ink-sub">✓ 풀어 본 시나리오예요</p>}
              <div className="mt-3 flex justify-end">
                <ButtonLink href={`/sim/${boss.scenario.id}`} variant={boss.completed ? "ghost" : "primary"}>
                  {boss.completed ? "다시 풀기" : "도전하기 →"}
                </ButtonLink>
              </div>
            </>
          )}
          <p className="mt-1 text-caption text-ink-sub">놓쳐도 다음 시즌에 다시 열려요</p>
        </section>
      )}
    </Card>
  );
}

export function SeasonBarSkeleton() {
  return (
    <Card>
      <div className="h-16 animate-pulse rounded-button bg-bg" role="status" aria-label="불러오는 중" />
    </Card>
  );
}
