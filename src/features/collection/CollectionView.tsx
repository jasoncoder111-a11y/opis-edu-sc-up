"use client";
import Link from "next/link";
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { cardRarity, type OpisEvent } from "@/domain/event";
import { badgeStatuses, type TaggedScenario } from "@/domain/gamification/badges";
import { mascotFor } from "@/domain/mascot";
import { MascotSlot } from "@/features/mascot/Woongzzi";
import { BadgeStrip } from "@/features/gamification/BadgeProgress";
import { FirstVisitTips } from "@/features/guide/FirstVisitTips";
import { useProgress } from "@/features/progress/useProgress";
import { ButtonLink, EmptyState } from "@/features/ui";
import { CardArt } from "./CardArt";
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
      <section aria-labelledby="badge-heading" data-guide="collection-badges" className="mb-5 rounded-card border border-line bg-surface p-4">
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
      {owned === 0 && (
        // 빼꼼: 웅찌가 붙잡은 기둥을 카드 왼쪽 테두리에 맞춰, 카드 가장자리에서 고개를 내민 것처럼 보인다
        // 빈 화면 안내 (09 G5): 채우는 방법 한 줄 + 바로 가기
        <EmptyState
          className="mb-4"
          mascot={<MascotSlot placement={mascotFor({ screen: "collection", owned })} className="-my-2 -ml-9 block" />}
          action={
            <ButtonLink href="/events" variant="ghost">
              사건 둘러보기
            </ButtonLink>
          }
        >
          첫 시나리오를 끝내면 카드가 생겨요
        </EmptyState>
      )}
      <ul className="grid grid-cols-3 gap-3" data-guide="collection-cards">
        {events.map((e) => {
          const got = !!progress.collection[e.id];
          const rare = cardRarity(e) === "rare";
          const isNew = got && fresh.has(e.id);
          return (
            <li key={e.id}>
              <Link
                href={`/events/${e.id}`}
                className={`flex h-full flex-col overflow-hidden rounded-card border text-caption ${
                  isNew ? "reward-new " : ""
                }${
                  got
                    ? rare
                      ? "border-2 border-rare bg-surface"
                      : "border-line bg-surface"
                    : "border-dashed border-line bg-bg text-ink-sub"
                }`}
              >
                <span className="relative block">
                  <CardArt event={e} locked={!got} className="aspect-[4/3] w-full" />
                  {isNew && (
                    <span className="absolute top-1.5 right-1.5 rounded-chip bg-surface px-1.5 text-green-700 dark:text-green-300">
                      NEW
                    </span>
                  )}
                  {!got && (
                    <span aria-hidden className="absolute top-1 left-1.5">
                      🔒
                    </span>
                  )}
                </span>
                <span className="flex flex-1 flex-col justify-between gap-1 p-2">
                  <span className="line-clamp-2">{got ? e.title : e.unit}</span>
                  <span className="text-ink-sub">
                    {e.eventDate.slice(0, 4)}
                    {/* 보이는 글자가 곧 링크 이름이 되도록 (WCAG 2.5.3), 상태만 화면 밖 글자로 덧붙인다 */}
                    <span className="sr-only">{` ${got ? "획득" : "미획득"}${rare ? " 희귀" : ""}${isNew ? " 새 카드" : ""}`}</span>
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      <p className="mt-4 text-caption text-ink-sub">희귀 카드(보라 테두리·은박 빛) = 1등급 또는 안전문화 결여로 등급 상향된 사건. 그림은 부지·호기·연도로 만든 상징이에요(보고서 그림 아님).</p>
      {/* 화면별 첫 방문 안내 (09 G2) */}
      <FirstVisitTips screen="collection" />
    </div>
  );
}
