"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { filterEvents, type EventFilter, type OpisEvent } from "@/domain/event";
import { mascotFor } from "@/domain/mascot";
import { REACTORS, reactorOf, type ReactorKey } from "@/domain/plant";
import { MascotSlot } from "@/features/mascot/Woongzzi";
import { useProgress } from "@/features/progress/useProgress";
import { EventChips, formatDate } from "@/features/ui";

type ChipKey = "all" | "grade1" | "culture" | "todo";
const CHIPS: { key: ChipKey; label: string }[] = [
  { key: "all", label: "전체" },
  { key: "grade1", label: "1등급" },
  { key: "culture", label: "안전문화" },
  { key: "todo", label: "미완료" },
];

/** 카드 머리 줄 `날짜 · 호기 · 노형`. 기준표에 없는 호기면 노형을 빼고 둔다 */
function reactorLabelOf(unit: string): string | undefined {
  const key = reactorOf(unit);
  return REACTORS.find((r) => r.key === key)?.label;
}

export function EventLibrary({ events }: { events: OpisEvent[] }) {
  const [progress] = useProgress();
  const [chip, setChip] = useState<ChipKey>("all");
  const [unit, setUnit] = useState("");
  const [reactor, setReactor] = useState<ReactorKey | "">("");
  const [query, setQuery] = useState("");
  const units = useMemo(() => [...new Set(events.map((e) => e.unit))].sort(), [events]);

  const filter: EventFilter = {
    grade1: chip === "grade1",
    safetyCulture: chip === "culture",
    unit: unit || undefined,
    reactor: reactor || undefined,
    query,
  };
  let list = filterEvents(events, filter);
  if (chip === "todo") list = list.filter((e) => !progress.collection[e.id]);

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
        {CHIPS.map((c) => (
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
        </div>
      )}
    </div>
  );
}
