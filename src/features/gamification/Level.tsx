import { levelFor } from "@/domain/gamification/level";
import { Card, ProgressBar } from "@/features/ui";

/** 홈 상단의 작은 레벨 칩 (🔥 연속일 옆) */
export function LevelChip({ xp }: { xp: number }) {
  const l = levelFor(xp);
  return (
    <span
      aria-label={`레벨 ${l.name}`}
      className="whitespace-nowrap rounded-chip bg-xp/15 px-3 py-1 font-semibold text-green-700 dark:text-green-300"
    >
      {l.name}
    </span>
  );
}

/** /me 레벨 카드: 이름, 다음 레벨까지 진행바 */
export function LevelCard({ xp }: { xp: number }) {
  const l = levelFor(xp);
  const span = l.nextXp === null ? 1 : l.nextXp - l.floorXp;
  const done = l.nextXp === null ? 1 : l.xp - l.floorXp;
  return (
    <Card>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-semibold">레벨</h2>
        <span className="text-caption text-ink-sub">Lv.{l.level}</span>
      </div>
      <p className="mt-1 text-title">{l.name}</p>
      <ProgressBar
        className="mt-3"
        value={done}
        max={span}
        fillClass="bg-xp"
        label="다음 레벨까지 진행"
        valueText={l.nextName ? `${l.nextName}까지 ${l.toNext} XP 남음` : "최고 레벨"}
      />
      <p className="mt-2 text-caption text-ink-sub">
        {l.nextName ? `${l.nextName}까지 ${l.toNext} XP` : "최고 레벨이에요. 계속 복습하며 감을 지켜요"}
      </p>
    </Card>
  );
}
