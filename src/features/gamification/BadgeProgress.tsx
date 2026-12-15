import { BADGE_MAX, type BadgeStatus } from "@/domain/gamification/badges";
import { ProgressBar } from "@/features/ui";

export const BADGE_ICON: Record<string, string> = {
  procedure: "📋",
  oe: "📚",
  emergency: "🚨",
  verification: "🔍",
  cap: "🛠️",
};

function statusText(b: BadgeStatus): string {
  if (!b.tier) return `이 유형 장면을 ${b.toNext}번 짚으면 브론즈`;
  if (!b.next) return `${b.tier.label} · 다 모았어요`;
  return `${b.tier.label} · ${b.next.label}까지 ${b.toNext}번`;
}

function valueText(b: BadgeStatus): string {
  return `${BADGE_MAX}개 중 ${Math.min(b.count, BADGE_MAX)}개${b.tier ? `, ${b.tier.label}` : ", 아직 시작 전"}`;
}

function BadgeIcon({ b, small = false }: { b: BadgeStatus; small?: boolean }) {
  const size = small ? "h-8 w-8 text-base" : "h-11 w-11 text-xl";
  return (
    <span
      aria-hidden
      className={`flex shrink-0 items-center justify-center rounded-full border ${size} ${
        b.tier ? "border-primary bg-primary-soft" : "border-dashed border-line bg-bg opacity-60 grayscale"
      }`}
    >
      {BADGE_ICON[b.badge.code] ?? "🏅"}
    </span>
  );
}

/** /me 배지 목록: 원형 아이콘 + 이름 + 등급 + 진행바 (05_UXUI 6절) */
export function BadgeList({ badges }: { badges: BadgeStatus[] }) {
  return (
    <ul className="space-y-3">
      {badges.map((b) => (
        <li key={b.badge.code} className="flex items-center gap-3 rounded-card border border-line bg-surface p-3">
          <BadgeIcon b={b} />
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline justify-between gap-2">
              <p className="font-semibold">{b.badge.name}</p>
              <p className="shrink-0 text-caption text-ink-sub">
                {Math.min(b.count, BADGE_MAX)} / {BADGE_MAX}
              </p>
            </div>
            <ProgressBar
              className="mt-1.5"
              value={b.count}
              max={BADGE_MAX}
              label={`${b.badge.name} 배지 진척`}
              valueText={valueText(b)}
            />
            <p className="mt-1 text-caption text-ink-sub">{statusText(b)}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}

/** /collection 상단의 짧은 배지 진척 (2열) */
export function BadgeStrip({ badges }: { badges: BadgeStatus[] }) {
  return (
    <ul className="grid grid-cols-2 gap-x-3 gap-y-2">
      {badges.map((b) => (
        <li key={b.badge.code} className="flex min-w-0 items-center gap-2">
          <BadgeIcon b={b} small />
          <div className="min-w-0 flex-1">
            <p className="truncate text-caption">
              {b.badge.name}
              {b.tier && <span className="text-ink-sub"> · {b.tier.label}</span>}
            </p>
            <ProgressBar
              className="mt-1"
              value={b.count}
              max={BADGE_MAX}
              label={`${b.badge.name} 배지 진척`}
              valueText={valueText(b)}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}
