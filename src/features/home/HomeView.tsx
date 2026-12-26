"use client";
import { useSyncExternalStore, type ReactNode } from "react";
import { firstRunStep } from "@/domain/guide";
import { mascotFor } from "@/domain/mascot";
import { LevelChip } from "@/features/gamification/Level";
import { MascotSlot } from "@/features/mascot/Woongzzi";
import { useProgress } from "@/features/progress/useProgress";
import { ButtonLink, Card } from "@/features/ui";

const noop = () => () => {};
const localHour = () => new Date().getHours();
const JOB_LABEL = { operator: "운전원", maintenance: "정비원", other: "기타" } as const;

export function HomeView({
  eventCount,
  todaysEvent,
  continueList,
  daily,
  team,
}: {
  eventCount: number;
  /** 오늘의 사건 카드·이어하기 (서버에서 게시 시나리오를 읽어 Suspense로 넘긴다) */
  todaysEvent: ReactNode;
  continueList?: ReactNode;
  /** 오늘의 3분 도전 카드 (서버에서 게시 시나리오를 읽어 Suspense로 넘긴다) */
  daily?: ReactNode;
  /** 이번 주 팀 목표 카드 (T5.6, 세션을 읽으므로 Suspense로 넘긴다) */
  team?: ReactNode;
}) {
  const [progress] = useProgress();
  // 인사 웅찌: 기기 시간 기준 (밤 교대에는 앉아있기)
  const hour = useSyncExternalStore(noop, localHour, () => null);

  const collected = Object.keys(progress.collection).length;
  const firstRun = firstRunStep(progress);

  return (
    <div className="space-y-5">
      <header className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          {hour !== null && <MascotSlot placement={mascotFor({ screen: "home", hour })} />}
          <div className="min-w-0">
          <h1 className="text-title">안녕하세요{progress.jobMode ? `, ${JOB_LABEL[progress.jobMode]}님` : ""}</h1>
          <p className="text-ink-sub">오늘도 3분이면 충분해요</p>
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap justify-end gap-1.5">
          <LevelChip xp={progress.xp} />
          <span className="whitespace-nowrap rounded-chip bg-streak/15 px-3 py-1 font-semibold text-orange-800 dark:text-orange-300">
            🔥 {progress.streak.current}일
          </span>
        </div>
      </header>

      {/* 첫 실행 흐름 안내 (09 G1): 직무 고르기 → 3분 체험. 끝내거나 "나중에 하기"를 고르면 사라진다 */}
      {firstRun !== "done" ? (
        <Card className="flex items-center justify-between gap-3">
          <p>{firstRun === "job" ? "처음이세요? 직무를 고르고 3분 체험부터 해 봐요" : "3분 체험으로 쓰는 법을 익혀 봐요"}</p>
          <ButtonLink href={firstRun === "job" ? "/onboarding" : "/onboarding/trial"}>
            {firstRun === "job" ? "시작하기" : "체험하기"}
          </ButtonLink>
        </Card>
      ) : (
        !progress.jobMode && (
          <Card className="flex items-center justify-between gap-3">
            <p>직무를 고르면 맞춤 시나리오를 준비해요</p>
            <ButtonLink href="/onboarding">고르기</ButtonLink>
          </Card>
        )
      )}

      {todaysEvent}

      {daily}

      {team}

      {continueList}

      <Card className="flex items-center justify-between">
        <div>
          <p className="text-caption text-ink-sub">사건 도감</p>
          <p className="text-title">
            {collected} / {eventCount}
          </p>
        </div>
        <ButtonLink href="/collection" variant="ghost">
          도감 보기
        </ButtonLink>
      </Card>
    </div>
  );
}
