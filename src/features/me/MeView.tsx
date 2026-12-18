"use client";
import Link from "next/link";
import { badgeStatuses, type TaggedScenario } from "@/domain/gamification/badges";
import { decisionProfile } from "@/domain/gamification/profile";
import { mascotFor } from "@/domain/mascot";
import { markDone } from "@/domain/guide";
import { removeNote } from "@/domain/progress";
import { MascotSlot } from "@/features/mascot/Woongzzi";
import { BadgeList } from "@/features/gamification/BadgeProgress";
import { DecisionRadar } from "@/features/gamification/DecisionRadar";
import { LevelCard } from "@/features/gamification/Level";
import { FirstVisitTips } from "@/features/guide/FirstVisitTips";
import { updateGuide, useProgress } from "@/features/progress/useProgress";
import { ButtonLink, Card, EmptyState } from "@/features/ui";

export function MeView({ scenarios }: { scenarios: TaggedScenario[] }) {
  const [progress, save] = useProgress();
  const badges = badgeStatuses(progress, scenarios);
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-3 gap-3 text-center">
        <Card>
          <p className="text-caption text-ink-sub">XP</p>
          <p className="text-title">{progress.xp}</p>
        </Card>
        <Card>
          <p className="text-caption text-ink-sub">연속일</p>
          <p className="text-title">🔥 {progress.streak.current}</p>
        </Card>
        <Card>
          <p className="text-caption text-ink-sub">휴식권</p>
          <p className="text-title">{progress.streak.restTokens}</p>
        </Card>
      </div>
      <LevelCard xp={progress.xp} />
      <DecisionRadar axes={decisionProfile(progress, scenarios)} />
      <section>
        <h2 className="mb-1 font-semibold">배지</h2>
        <p className="mb-2 text-caption text-ink-sub">원인유형별로 짚은 장면 수예요. 다시 풀어도 쌓여요.</p>
        <BadgeList badges={badges} />
      </section>
      <section data-guide="me-notes">
        <div className="mb-2 flex items-center gap-3">
          <MascotSlot placement={mascotFor({ screen: "me", notes: progress.notes.length })} />
          <div className="min-w-0">
            <h2 className="font-semibold">오답·함정 노트</h2>
            {progress.notes.length > 0 && <p className="text-caption text-ink-sub">다시 풀어 볼까요?</p>}
          </div>
        </div>
        {progress.notes.length === 0 ? (
          // 빈 화면 안내 (09 G5). 웅찌(엄지 척)는 노트 제목 옆에 이미 있어 여기엔 두지 않는다(한 화면 하나)
          <EmptyState
            action={
              <ButtonLink href="/events" variant="ghost">
                사건 둘러보기
              </ButtonLink>
            }
          >
            아직 없어요. 시뮬레이션에서 놓친 장면이 여기에 모여요.
          </EmptyState>
        ) : (
          <ul className="space-y-2">
            {progress.notes.map((n) => (
              <li key={n.id} className="rounded-card border border-line bg-surface p-3">
                <p>{n.body}</p>
                <div className="mt-2 flex gap-3 text-caption">
                  <Link
                    href={`/sim/${n.scenarioId}`}
                    // 처음 5단계 ⑤ "오답 노트에서 다시 풀기" (09 G3)
                    onClick={() => void updateGuide((g) => markDone(g, "retriedNote"))}
                    className="text-primary"
                  >
                    다시 풀기
                  </Link>
                  <button type="button" className="text-ink-sub" onClick={() => save(removeNote(progress, n.id))}>
                    지우기
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
      <Link href="/me/settings" data-guide="me-settings" className="block rounded-card border border-line bg-surface p-4">
        설정 · 정보 →
      </Link>
      {/* 화면별 첫 방문 안내 (09 G2) */}
      <FirstVisitTips screen="me" />
    </div>
  );
}
