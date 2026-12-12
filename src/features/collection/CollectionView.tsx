"use client";
import Link from "next/link";
import { cardRarity, type OpisEvent } from "@/domain/event";
import { badgeStatuses, type TaggedScenario } from "@/domain/gamification/badges";
import { BadgeStrip } from "@/features/gamification/BadgeProgress";
import { useProgress } from "@/features/progress/useProgress";

export function CollectionView({ events, scenarios }: { events: OpisEvent[]; scenarios: TaggedScenario[] }) {
  const [progress] = useProgress();
  const owned = events.filter((e) => progress.collection[e.id]).length;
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
          return (
            <li key={e.id}>
              <Link
                href={`/events/${e.id}`}
                aria-label={`${e.title} ${got ? "획득" : "미획득"}${rare ? " 희귀" : ""}`}
                className={`flex aspect-[3/4] flex-col justify-between rounded-card border p-2 text-caption ${
                  got
                    ? rare
                      ? "border-2 border-rare bg-surface"
                      : "border-line bg-surface"
                    : "border-dashed border-line bg-bg text-ink-sub"
                }`}
              >
                <span>{got ? "✓" : "🔒"}</span>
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
