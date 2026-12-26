"use client";
import Link from "next/link";
import { useSyncExternalStore } from "react";
import type { OpisEvent } from "@/domain/event";
import { pickTodaysEvent } from "@/domain/focusOrder";
import { continueScenarios, scenarioForEvent, type HomeScenario } from "@/domain/homeScenarios";
import { localToday, useProgress } from "@/features/progress/useProgress";
import { ButtonLink, Card, EventChips, formatDate } from "@/features/ui";

const noop = () => () => {};
const LOADING = <div className="mt-2 h-20 animate-pulse rounded-button bg-bg" role="status" aria-label="불러오는 중" />;

export function TodaysEventCardSkeleton() {
  return (
    <Card>
      <p className="text-caption text-ink-sub">오늘의 사건 · ⏱ 3분</p>
      {LOADING}
    </Card>
  );
}

/** 홈 "오늘의 사건". pool = 시나리오가 있는 사건(없으면 전체). 노형·발전소를 골랐으면 내 노형 먼저, 주 2일은 다른 노형 (T3.18) */
export function TodaysEventCard({ pool, scenarios }: { pool: OpisEvent[]; scenarios: HomeScenario[] }) {
  const [progress] = useProgress();
  // 서버 렌더링에서는 날짜를 정하지 않고, 기기 시간대 기준으로 브라우저에서 정한다
  const today = useSyncExternalStore(noop, localToday, () => null);
  const pick = today ? pickTodaysEvent(pool, today, progress.plantFocus) : undefined;
  const todays = pick?.event;
  if (!todays) return <TodaysEventCardSkeleton />;
  const scenario = scenarioForEvent(scenarios, todays.id, progress.jobMode);

  return (
    <Card>
      <p className="text-caption text-ink-sub">
        오늘의 사건 · ⏱ 3분{pick.kind === "other" && " · 다른 노형 사건"}
      </p>
      <h2 className="mt-1 text-title">{todays.title}</h2>
      <p className="mt-1 text-caption text-ink-sub">
        {formatDate(todays.eventDate)} · {todays.unit}
      </p>
      <div className="mt-2">
        <EventChips event={todays} />
      </div>
      {pick.focusEmpty && (
        <p className="mt-2 text-caption text-ink-sub">
          내 노형 시나리오는 준비 중이에요. 다른 노형 사건도 배울 점이 많아요
        </p>
      )}
      <div className="mt-4 flex justify-end">
        <ButtonLink href={scenario ? `/sim/${scenario.id}` : `/events/${todays.id}`}>
          {scenario ? "시작 →" : "살펴보기 →"}
        </ButtonLink>
      </div>
    </Card>
  );
}

/** 홈 "이어하기": 마치지 않은 시나리오 몇 개 (05_UXUI 5.2) */
export function ContinueList({ scenarios }: { scenarios: HomeScenario[] }) {
  const [progress] = useProgress();
  const next = continueScenarios(scenarios, progress.completedScenarios, progress.jobMode);
  if (next.length === 0) return null;
  return (
    <section>
      <h2 className="mb-2 font-semibold">이어하기</h2>
      <ul className="space-y-2">
        {next.map((s) => (
          <li key={s.id}>
            <Link href={`/sim/${s.id}`} className="block rounded-card border border-line bg-surface p-3">
              ▸ {s.title}
              <span className="ml-2 text-caption text-ink-sub">장면 {s.sceneCount}개</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
