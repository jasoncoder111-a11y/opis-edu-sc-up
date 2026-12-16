import Link from "next/link";
import { MARK_BANG, MARK_DOT_R, MARK_DOTS, MARK_QUESTION } from "@/features/brand/mark";
import { SITE_NAME, SITE_SUBTITLE } from "@/features/brand/site";

/** 로고 "?!" 타일. 색은 토큰(primary·on-primary)이라 다크 모드를 따라간다. 뜻은 옆 글자가 전하므로 장식 처리 */
function BrandMark({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden className="shrink-0">
      <rect width="64" height="64" rx="14" className="fill-primary" />
      <g className="fill-none stroke-on-primary" strokeWidth="6.5" strokeLinecap="round" strokeLinejoin="round">
        <path d={MARK_QUESTION} />
        <path d={MARK_BANG} />
      </g>
      {MARK_DOTS.map(([cx, cy]) => (
        <circle key={cx} cx={cx} cy={cy} r={MARK_DOT_R} className="fill-on-primary" />
      ))}
    </svg>
  );
}

/**
 * 상단 바 (05_UXUI 5.0절): 왼쪽 "?! 나라면" 로고·부제 → 홈, 오른쪽 "?" → 사용법.
 * 웅찌는 넣지 않는다(한 화면에 하나, 05_UXUI 6-1). 비공식 표기는 사용법·공유 미리보기에만 둔다.
 */
export function TopBar() {
  return (
    <header className="flex min-h-12 items-center gap-2 px-4 pt-2">
      {/* 링크 이름 "나라면 홈"은 보이는 글자 "나라면"을 담는다(WCAG 2.5.3). 부제는 링크 밖 설명 */}
      <Link href="/" aria-label={`${SITE_NAME} 홈`} className="flex min-h-12 shrink-0 items-center gap-2">
        <BrandMark size={28} />
        <span className="text-title font-bold text-ink">{SITE_NAME}</span>
      </Link>
      <p className="min-w-0 flex-1 text-caption leading-snug text-ink-sub">{SITE_SUBTITLE}</p>
      <Link
        href="/me/settings/guide"
        aria-label="사용법"
        className="flex size-12 shrink-0 items-center justify-center rounded-full text-ink-sub"
      >
        <span
          aria-hidden
          className="flex size-8 items-center justify-center rounded-full border-2 border-line text-body font-bold leading-none"
        >
          ?
        </span>
      </Link>
    </header>
  );
}
