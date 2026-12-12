"use client";
import Link from "next/link";
import { removeNote } from "@/domain/progress";
import { useProgress } from "@/features/progress/useProgress";
import { Card } from "@/features/ui";

export function MeView() {
  const [progress, save] = useProgress();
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
      <section>
        <h2 className="mb-2 font-semibold">오답·함정 노트</h2>
        {progress.notes.length === 0 ? (
          <p className="text-ink-sub">아직 없어요. 시뮬레이션에서 놓친 장면이 여기에 모여요.</p>
        ) : (
          <ul className="space-y-2">
            {progress.notes.map((n) => (
              <li key={n.id} className="rounded-card border border-line bg-surface p-3">
                <p>{n.body}</p>
                <div className="mt-2 flex gap-3 text-caption">
                  <Link href={`/sim/${n.scenarioId}`} className="text-primary">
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
      <Link href="/me/settings" className="block rounded-card border border-line bg-surface p-4">
        설정 · 정보 →
      </Link>
    </div>
  );
}
