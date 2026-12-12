"use client";
import Link from "next/link";
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { cardRarity, type OpisEvent } from "@/domain/event";
import { badgeStatuses, type TaggedScenario } from "@/domain/gamification/badges";
import { BadgeStrip } from "@/features/gamification/BadgeProgress";
import { useProgress } from "@/features/progress/useProgress";
import {
  markCollectionSeen,
  newlyEarnedIds,
  readCollectionSeen,
  subscribeCollectionSeen,
} from "@/features/reward/collectionSeen";

export function CollectionView({ events, scenarios }: { events: OpisEvent[]; scenarios: TaggedScenario[] }) {
  const [progress] = useProgress();
  const owned = events.filter((e) => progress.collection[e.id]).length;
  // 새로 얻은 카드는 처음 볼 때 한 번만 강조: 보는 동안엔 유지하고 도감을 떠날 때 본 것으로 기록
  const lastSeen = useSyncExternalStore(subscribeCollectionSeen, readCollectionSeen, () => null);
  const hydrated = useSyncExternalStore(subscribeCollectionSeen, () => true, () => false);
  const fresh = useMemo(
    () => (hydrated ? newlyEarnedIds(progress.collection, lastSeen) : new Set<string>()),
    [hydrated, progress.collection, lastSeen],
  );
  useEffect(() => {
    const mark = () => markCollectionSeen(new Date().toISOString());
    window.addEventListener("pagehide", mark);
    return () => {
      window.removeEventListener("pagehide", mark);
      mark();
    };
  }, []);
  const badges = badgeStatuses(progress, scenarios);
  return (
    <div>
      <section aria-labelledby="badge-heading" className="mb-5 rounded-card border border-line bg-surface p-4">
        <div className="mb-3 flex items-baseline justify-between">
          <h2 id="badge-heading" className="font-semibold">
            배지
          </h2>
          <Link href="/me" className="text-caption text-primary">
            자세히
          </Link>
        </div>
        <BadgeStrip badges={badges} />
      </section>
      <p className="mb-4 text-title">
        {owned} / {events.length}
      </p>
      <ul className="grid grid-cols-3 gap-3">
        {events.map((e) => {
          const got = !!progress.collection[e.id];
          const rare = cardRarity(e) === "rare";
          const isNew = got && fresh.has(e.id);
          return (
            <li key={e.id}>
              <Link
                href={`/events/${e.id}`}
                aria-label={`${e.title} ${got ? "획득" : "미획득"}${rare ? " 희귀" : ""}${isNew ? " 새 카드" : ""}`}
                className={`flex aspect-[3/4] flex-col justify-between rounded-card border p-2 text-caption ${
                  isNew ? "reward-new " : ""
                }${
                  got
                    ? rare
                      ? "border-2 border-rare bg-surface"
                      : "border-line bg-surface"
                    : "border-dashed border-line bg-bg text-ink-sub"
                }`}
              >
                <span className="flex items-center justify-between">
                  <span>{got ? "✓" : "🔒"}</span>
                  {isNew && (
                    <span className="rounded-chip bg-xp/15 px-1.5 text-green-700 dark:text-green-300">NEW</span>
                  )}
                </span>
                <span className="line-clamp-3">{got ? e.title : e.unit}</span>
                <span className="text-ink-sub">{e.eventDate.slice(0, 4)}</span>
              </Link>
            </li>
          );
        })}
      </ul>
      <p className="mt-4 text-caption text-ink-sub">희귀 카드(보라 테두리) = 1등급 또는 안전문화 결여로 등급 상향된 사건</p>
    </div>
  );
}
