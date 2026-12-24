"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { filterByJob, filterEvents, type EventFilter, type EventJobs, type OpisEvent } from "@/domain/event";
import { mascotFor } from "@/domain/mascot";
import { REACTORS, plantChoices, reactorOf, type ReactorKey } from "@/domain/plant";
import { choicesWithEvents, focusReactor } from "@/domain/plantFocus";
import { MascotSlot } from "@/features/mascot/Woongzzi";
import { useProgress } from "@/features/progress/useProgress";
import { EventChips, formatDate } from "@/features/ui";

type ChipKey = "all" | "grade1" | "culture" | "job" | "todo";
const CHIPS: { key: ChipKey; label: string }[] = [
  { key: "all", label: "전체" },
  { key: "grade1", label: "1등급" },
  { key: "culture", label: "안전문화" },
  { key: "job", label: "내 직무" },
  { key: "todo", label: "미완료" },
];

/** 학습자 선택(T3.16)에 따른 빠른 칩 (T3.17·T3.18, docs/13 5.3절): 켜면 그것만 */
type MineKey = "reactor" | "plant";
const PLANT_CHOICES = plantChoices();

/** 발전소 드롭다운 표시: 운영 중이 아닌 호기가 있으면 기준표 상태 라벨을 붙인다 */
function plantOptionLabel(c: (typeof PLANT_CHOICES)[number]): string {
  return c.statusLabel ? `${c.label} · ${c.statusLabel}` : c.label;
}

/** 카드 머리 줄 `날짜 · 호기 · 노형`. 기준표에 없는 호기면 노형을 빼고 둔다 */
function reactorLabelOf(unit: string): string | undefined {
  const key = reactorOf(unit);
  return REACTORS.find((r) => r.key === key)?.label;
}

/**
 * `jobs`: 사건별 학습자에게 보이는 시나리오 직무 (저장소 예시 + 게시본). 아직 못 읽었으면(Suspense 대기) 없음 →
 * "내 직무" 칩을 숨긴다. 직무를 고르지 않은 학습자에게도 숨긴다.
 */
export function EventLibrary({ events, jobs }: { events: OpisEvent[]; jobs?: EventJobs }) {
  const [progress] = useProgress();
  const myJob = jobs ? progress.jobMode : null;
  const chips = myJob ? CHIPS : CHIPS.filter((c) => c.key !== "job");
  const [chip, setChip] = useState<ChipKey>("all");
  const [unit, setUnit] = useState("");
  const [reactor, setReactor] = useState<ReactorKey | "">("");
  const [plant, setPlant] = useState("");
  const [mine, setMine] = useState<MineKey | null>(null);
  const [query, setQuery] = useState("");
  const units = useMemo(() => [...new Set(events.map((e) => e.unit))].sort(), [events]);
  const withEvents = useMemo(() => choicesWithEvents(events.map((e) => e.unit), PLANT_CHOICES), [events]);

  // 선택이 노형이면 "내 노형", 발전소면 "내 발전소"(공개 사건이 없으면 숨김) + "같은 노형"
  const focus = progress.plantFocus;
  const myReactor = focusReactor(focus, PLANT_CHOICES);
  const mineChips: { key: MineKey; label: string }[] = !focus
    ? []
    : focus.kind === "reactor"
      ? [{ key: "reactor", label: "내 노형" }]
      : [
          ...(withEvents.has(focus.key) ? [{ key: "plant" as const, label: "내 발전소" }] : []),
          ...(myReactor ? [{ key: "reactor" as const, label: "같은 노형" }] : []),
        ];
  const mineOn = mine && mineChips.some((c) => c.key === mine) ? mine : null;

  const filter: EventFilter = {
    grade1: chip === "grade1",
    safetyCulture: chip === "culture",
    unit: unit || undefined,
    reactor: reactor || undefined,
    plant: plant || undefined,
    query,
  };
  let list = filterEvents(events, filter);
  if (mineOn === "reactor" && myReactor) list = filterEvents(list, { reactor: myReactor });
  if (mineOn === "plant" && focus?.kind === "plant") list = filterEvents(list, { plant: focus.key });
  if (chip === "job" && myJob && jobs) list = filterByJob(list, jobs, myJob);
  if (chip === "todo") list = list.filter((e) => !progress.collection[e.id]);

  /** 빈 상태 [노형 전체 보기]: 내 노형·발전소 칩과 노형·발전소 드롭다운을 푼다 */
  const showAllReactors = () => {
    setMine(null);
    setReactor("");
    setPlant("");
  };

  return (
    <div>
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="사건명·호기 검색"
        aria-label="사건 검색"
        className="mb-3 min-h-12 w-full rounded-button border border-line bg-surface px-4"
      />
      <div className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1" role="group" aria-label="필터">
        {chips.map((c) => (
          <button
            key={c.key}
            type="button"
            aria-pressed={chip === c.key}
            onClick={() => setChip(c.key)}
            className={`min-h-10 shrink-0 rounded-chip border px-4 ${
              chip === c.key ? "border-primary bg-primary-soft text-primary" : "border-line bg-surface text-ink-sub"
            }`}
          >
            {c.label}
          </button>
        ))}
        {mineChips.map((c) => (
          <button
            key={c.key}
            type="button"
            aria-pressed={mineOn === c.key}
            onClick={() => setMine(mineOn === c.key ? null : c.key)}
            className={`min-h-10 shrink-0 rounded-chip border px-4 ${
              mineOn === c.key ? "border-primary bg-primary-soft text-primary" : "border-line bg-surface text-ink-sub"
            }`}
          >
            {c.label}
          </button>
        ))}
        <select
          value={reactor}
          onChange={(e) => setReactor(e.target.value as ReactorKey | "")}
          aria-label="노형"
          className="min-h-10 shrink-0 rounded-chip border border-line bg-surface px-3 text-ink-sub"
        >
          <option value="">노형 전체</option>
          {REACTORS.map((r) => (
            <option key={r.key} value={r.key}>
              {r.label}
            </option>
          ))}
        </select>
        <select
          value={plant}
          onChange={(e) => setPlant(e.target.value)}
          aria-label="발전소"
          className="min-h-10 shrink-0 rounded-chip border border-line bg-surface px-3 text-ink-sub"
        >
          <option value="">발전소 전체</option>
          {PLANT_CHOICES.map((c) => (
            <option key={c.key} value={c.key}>
              {plantOptionLabel(c)}
            </option>
          ))}
        </select>
        <select
          value={unit}
          onChange={(e) => setUnit(e.target.value)}
          aria-label="호기"
          className="min-h-10 shrink-0 rounded-chip border border-line bg-surface px-3 text-ink-sub"
        >
          <option value="">호기 전체</option>
          {units.map((u) => (
            <option key={u} value={u}>
              {u}
            </option>
          ))}
        </select>
      </div>
      <p className="mb-2 text-caption text-ink-sub">{list.length}건</p>
      <ul className="space-y-3">
        {list.map((e) => (
          <li key={e.id}>
            <Link href={`/events/${e.id}`} className="block rounded-card border border-line bg-surface p-4 shadow-card">
              <p className="text-caption text-ink-sub">
                {formatDate(e.eventDate)} · {e.unit}
                {reactorLabelOf(e.unit) && ` · ${reactorLabelOf(e.unit)}`}
                {progress.collection[e.id] && <span className="ml-2 text-green-700 dark:text-green-300">✓ 완료</span>}
              </p>
              <p className="mt-1 line-clamp-2 font-semibold">{e.title}</p>
              <div className="mt-2">
                <EventChips event={e} />
              </div>
            </Link>
          </li>
        ))}
      </ul>
      {list.length === 0 && (
        <div className="flex flex-col items-center gap-2 py-10 text-center text-ink-sub">
          <MascotSlot placement={mascotFor({ screen: "library", resultCount: 0 })} />
          <p>조건에 맞는 사건이 없어요</p>
          <p className="text-caption">조건을 바꿔 다시 찾아볼까요?</p>
          {mineOn && (
            <button
              type="button"
              onClick={showAllReactors}
              className="mt-2 min-h-12 rounded-button border border-line bg-surface px-4 font-semibold text-primary"
            >
              노형 전체 보기
            </button>
          )}
        </div>
      )}
    </div>
  );
}
