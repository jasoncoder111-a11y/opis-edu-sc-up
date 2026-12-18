import Link from "next/link";
import type { ReactNode } from "react";
import type { OpisEvent } from "@/domain/event";

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className={`rounded-card bg-surface p-4 shadow-card border border-line ${className}`}>{children}</div>
  );
}

type Tone = "neutral" | "grade" | "culture" | "rare" | "xp" | "caution";
const toneClass: Record<Tone, string> = {
  neutral: "bg-bg text-ink-sub border-line",
  grade: "bg-primary-soft text-primary border-transparent",
  culture: "bg-culture/15 text-sky-700 dark:text-sky-300 border-transparent",
  rare: "bg-rare/15 text-purple-700 dark:text-purple-300 border-transparent",
  xp: "bg-xp/15 text-green-800 dark:text-green-300 border-transparent",
  caution: "bg-caution/15 text-amber-700 dark:text-amber-300 border-transparent",
};

export function Chip({ children, tone = "neutral" }: { children: ReactNode; tone?: Tone }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-chip border px-2.5 py-0.5 text-caption ${toneClass[tone]}`}>
      {children}
    </span>
  );
}

/**
 * 사건 칩: 등급 · 고장원인(OPIS 목록 원인 칸 표기 그대로) · 안전문화 결여 (05_UXUI 3절, 색만으로 의미 전달 금지 → 텍스트 병기).
 * 고장원인은 저장소 사건(index.csv)에만 있다 → 관리자 화면(DB 사건)처럼 값이 없으면 칩을 빼고 그린다.
 */
export function EventChips({
  event,
}: {
  event: Pick<OpisEvent, "inesGrade" | "safetyCultureUpgrade"> & { failureCause?: string | null };
}) {
  return (
    <span className="flex flex-wrap gap-1.5">
      <Chip tone={event.inesGrade >= 1 ? "grade" : "neutral"}>{event.inesGrade}등급</Chip>
      {event.failureCause && (
        <Chip>
          <span className="sr-only">고장원인 </span>
          {event.failureCause}
        </Chip>
      )}
      {event.safetyCultureUpgrade && <Chip tone="culture">안전문화 결여</Chip>}
    </span>
  );
}

export function ButtonLink({
  href,
  children,
  variant = "primary",
}: {
  href: string;
  children: ReactNode;
  variant?: "primary" | "ghost";
}) {
  const cls =
    variant === "primary"
      ? "bg-primary text-on-primary"
      : "bg-surface text-ink border border-line";
  return (
    <Link href={href} className={`inline-flex min-h-12 shrink-0 items-center justify-center whitespace-nowrap rounded-button px-5 font-semibold ${cls}`}>
      {children}
    </Link>
  );
}

/** 사람 검수 전 콘텐츠 라벨 (UX 7-1, CLAUDE.md: 미검수 콘텐츠는 표시 필수) */
export function SampleLabel() {
  return <p className="text-caption text-ink-sub">🤖 예시 · 미검수 콘텐츠예요. 공식 절차서를 우선하세요.</p>;
}

/** AI 교차 검수를 통과해 사람이 게시한 시나리오 표시. 전문가 검수 전이므로 그렇게 밝힌다 (docs/15, KO 결정 12-17) */
export function CrossCheckedLabel() {
  return <p className="text-caption text-ink-sub">🤖 AI 교차 검수 · 전문가 미검수 콘텐츠예요. 공식 절차서를 우선하세요.</p>;
}

/** 사람이 검수해 게시한 콘텐츠 표시 (사건 구조화) */
export function ReviewedLabel() {
  return <p className="text-caption text-ink-sub">✓ 사람 검수를 거쳐 게시한 콘텐츠예요. 공식 절차서를 우선하세요.</p>;
}

/** 게시 전·예시는 "예시 · 미검수", 게시한 시나리오는 "AI 교차 검수 · 전문가 미검수", 게시한 구조화는 "사람 검수" */
export function ContentLabel({ reviewed, kind = "scenario" }: { reviewed: boolean; kind?: "scenario" | "structure" }) {
  if (!reviewed) return <SampleLabel />;
  return kind === "structure" ? <ReviewedLabel /> : <CrossCheckedLabel />;
}

export function PageTitle({ children, sub }: { children: ReactNode; sub?: ReactNode }) {
  return (
    <header className="mb-4">
      <h1 className="text-display">{children}</h1>
      {sub && <p className="mt-1 text-ink-sub">{sub}</p>}
    </header>
  );
}

export function formatDate(iso: string): string {
  return iso.replaceAll("-", ".");
}

/** 접근 가능한 진행바 (role=progressbar + 이름·값 텍스트). 색은 토큰 클래스로만 받는다 */
export function ProgressBar({
  value,
  max,
  label,
  valueText,
  fillClass = "bg-primary",
  className = "",
}: {
  value: number;
  max: number;
  label: string;
  valueText: string;
  fillClass?: string;
  className?: string;
}) {
  const safeMax = max > 0 ? max : 1;
  const now = Math.min(Math.max(value, 0), safeMax);
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={safeMax}
      aria-valuenow={now}
      aria-valuetext={valueText}
      className={`h-2 w-full overflow-hidden rounded-chip bg-bg ${className}`}
    >
      <div className={`h-full rounded-chip ${fillClass}`} style={{ width: `${(now / safeMax) * 100}%` }} />
    </div>
  );
}

/**
 * 빈 화면 안내 (09 G5, T9.6): "무엇을 하면 채워지는지" 한 줄 + 바로 가기. 노트·도감·팀·라이브러리 검색 결과가 같은 모양을 쓴다.
 * 웅찌는 배치표(05_UXUI 6-1)가 허락한 자리에서만 화면이 `mascot`으로 넘긴다 — 못 불러오면 사라져도 문구만으로 성립한다.
 * 바로 가기는 `action`(링크면 `ButtonLink variant="ghost"`, 화면 안 동작이면 같은 모양의 버튼).
 */
export function EmptyState({
  children,
  mascot,
  action,
  className = "",
}: {
  children: ReactNode;
  mascot?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={`overflow-hidden rounded-card border border-dashed border-line p-3 ${className}`}>
      <div className="flex items-center gap-2">
        {mascot}
        <p className="min-w-0 text-ink-sub">{children}</p>
      </div>
      {action && <div className="mt-3 flex justify-end">{action}</div>}
    </div>
  );
}

/** 빈 화면 안내의 화면 안 동작 버튼 (ButtonLink ghost와 같은 모양) */
export function EmptyStateButton({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex min-h-12 shrink-0 items-center justify-center whitespace-nowrap rounded-button border border-line bg-surface px-5 font-semibold text-ink"
    >
      {children}
    </button>
  );
}
