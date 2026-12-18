"use client";
import Link from "next/link";
import { useSyncExternalStore, type ReactNode } from "react";
import type { OpisEvent } from "@/domain/event";
import { pickTodaysEvent } from "@/domain/focusOrder";
import { checklistView, firstRunStep } from "@/domain/guide";
import type { Scenario } from "@/domain/scenario";
import { mascotFor } from "@/domain/mascot";
import { LevelChip } from "@/features/gamification/Level";
import { FirstVisitTips } from "@/features/guide/FirstVisitTips";
import { GuideChecklist } from "@/features/guide/GuideChecklist";
import { MascotSlot } from "@/features/mascot/Woongzzi";
import { localToday, useProgress, useProgressReady } from "@/features/progress/useProgress";
import { ButtonLink, Card, EventChips, formatDate } from "@/features/ui";

const noop = () => () => {};
const localHour = () => new Date().getHours();
const JOB_LABEL = { operator: "운전원", maintenance: "정비원", other: "기타" } as const;

export function HomeView({
  events,
  scenarios,
  daily,
  team,
}: {
  events: OpisEvent[];
  scenarios: Scenario[];
  /** 오늘의 3분 도전 카드 (서버에서 게시 시나리오를 읽어 Suspense로 넘긴다) */
  daily?: ReactNode;
  /** 이번 주 팀 목표 카드 (T5.6, 세션을 읽으므로 Suspense로 넘긴다) */
  team?: ReactNode;
}) {
  const [progress] = useProgress();
  const ready = useProgressReady();
  // 서버 렌더링에서는 날짜를 정하지 않고, 기기 시간대 기준으로 브라우저에서 정한다
  const today = useSyncExternalStore(noop, localToday, () => null);
  // 인사 웅찌: 기기 시간 기준 (밤 교대에는 앉아있기)
  const hour = useSyncExternalStore(noop, localHour, () => null);

  // 오늘의 사건: 시나리오가 있는 사건을 우선 추천. 노형·발전소를 골랐으면 내 노형 먼저, 주 2일은 다른 노형 (T3.18)
  const withScenario = events.filter((e) => scenarios.some((s) => s.eventId === e.id));
  const pool = withScenario.length > 0 ? withScenario : events;
  const pick = today ? pickTodaysEvent(pool, today, progress.plantFocus) : undefined;
  const todays = pick?.event;
  const todaysScenario = todays && scenarios.find((s) => s.eventId === todays.id);
  const notDone = scenarios.filter((s) => !progress.completedScenarios.includes(s.id));
  const collected = Object.keys(progress.collection).length;
  const firstRun = firstRunStep(progress);
  // 처음 5단계 (09 G3): 진도를 다 불러온 뒤에만 (로그인 사용자 진도는 늦게 온다)
  const checklist = ready ? checklistView(progress) : ({ kind: "hidden" } as const);
  // 웅찌는 한 화면에 하나: 5단계 완료 안내가 보이는 동안은 인사 대신 그 카드에
  const mascot = hour === null ? null : mascotFor({ screen: "home", hour, guideComplete: checklist.kind === "complete" });

  return (
    <div className="space-y-5">
      <header className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          {checklist.kind !== "complete" && <MascotSlot placement={mascot} />}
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
        // 5단계 카드가 보이면 ① 직무 고르기가 그 안에 있다
        !progress.jobMode &&
        checklist.kind !== "steps" && (
          <Card className="flex items-center justify-between gap-3">
            <p>직무를 고르면 맞춤 시나리오를 준비해요</p>
            <ButtonLink href="/onboarding">고르기</ButtonLink>
          </Card>
        )
      )}

      <GuideChecklist view={checklist} mascot={checklist.kind === "complete" ? mascot : null} />

      <Card>
        <p className="text-caption text-ink-sub">
          오늘의 사건 · ⏱ 3분{pick?.kind === "other" && " · 다른 노형 사건"}
        </p>
        {todays ? (
          <>
            <h2 className="mt-1 text-title">{todays.title}</h2>
            <p className="mt-1 text-caption text-ink-sub">
              {formatDate(todays.eventDate)} · {todays.unit}
            </p>
            <div className="mt-2">
              <EventChips event={todays} />
            </div>
            {pick?.focusEmpty && (
              <p className="mt-2 text-caption text-ink-sub">
                내 노형 시나리오는 준비 중이에요. 다른 노형 사건도 배울 점이 많아요
              </p>
            )}
            <div className="mt-4 flex justify-end" data-guide="home-today">
              <ButtonLink href={todaysScenario ? `/sim/${todaysScenario.id}` : `/events/${todays.id}`}>
                {todaysScenario ? "시작 →" : "살펴보기 →"}
              </ButtonLink>
            </div>
          </>
        ) : (
          <div className="mt-2 h-20 animate-pulse rounded-button bg-bg" role="status" aria-label="불러오는 중" />
        )}
      </Card>

      {daily}

      {team}

      {notDone.length > 0 && (
        <section>
          <h2 className="mb-2 font-semibold">이어하기</h2>
          <ul className="space-y-2">
            {notDone.map((s) => (
              <li key={s.id}>
                <Link href={`/sim/${s.id}`} className="block rounded-card border border-line bg-surface p-3">
                  ▸ {s.title}
                  <span className="ml-2 text-caption text-ink-sub">장면 {s.scenes.length}개</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <Card className="flex items-center justify-between">
        <div>
          <p className="text-caption text-ink-sub">사건 도감</p>
          <p className="text-title">
            {collected} / {events.length}
          </p>
        </div>
        <ButtonLink href="/collection" variant="ghost">
          도감 보기
        </ButtonLink>
      </Card>

      {/* 화면별 첫 방문 안내 (09 G2) */}
      <FirstVisitTips screen="home" />
    </div>
  );
}
