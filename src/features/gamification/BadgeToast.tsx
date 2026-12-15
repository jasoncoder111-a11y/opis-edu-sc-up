"use client";
import { useEffect, useState } from "react";
import type { EarnedTier } from "@/domain/gamification/badges";
import { BADGE_ICON } from "./BadgeProgress";

/** 잠시 보였다 사라진다. 같은 내용은 /me 배지 목록에서 언제든 다시 볼 수 있다 */
const TOAST_MS = 5000;

/**
 * 배지 획득 토스트 (05_UXUI 6절 "획득 시 토스트 1회"). 완료 화면 위쪽에 겹쳐 뜬다.
 * 모션은 CSS(animate-reward-rise)만, 모션 줄이기 설정이면 globals.css 규칙이 애니메이션을 없앤다.
 * 스크린리더에는 role="status"로 한 번 읽힌다. 라이브 영역은 내용이 들어오기 전부터 DOM에 있어야 읽히므로
 * 시뮬레이션 내내 빈 채로 두고(SimPlayer), 배지를 얻으면 그 안을 채운다 (T8.2).
 * 효과음·진동은 완료 신호(rewardFeedback)로 이미 나가 따로 내지 않는다.
 */
export function BadgeToast({ earned }: { earned: EarnedTier[] }) {
  const [closed, setClosed] = useState(false);
  const open = !closed && earned.length > 0;
  useEffect(() => {
    if (earned.length === 0) return;
    const t = setTimeout(() => setClosed(true), TOAST_MS);
    return () => clearTimeout(t);
  }, [earned]);
  return (
    <div className="pointer-events-none fixed inset-x-0 top-3 z-50 mx-auto w-full max-w-xl px-4">
      <div
        className={
          open
            ? "pointer-events-auto flex animate-reward-rise items-start gap-3 rounded-card border border-primary bg-surface p-3 text-left shadow-card"
            : "sr-only"
        }
        style={open ? { animationDelay: "400ms" } : undefined}
      >
        <div role="status" className="min-w-0 flex-1">
          {open && (
            <>
              <p className="font-semibold">배지를 얻었어요</p>
              <ul className="mt-1 space-y-1">
                {earned.map((e) => (
                  <li key={e.badge.code} className="flex items-center gap-2">
                    <span
                      aria-hidden
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-primary bg-primary-soft"
                    >
                      {BADGE_ICON[e.badge.code] ?? "🏅"}
                    </span>
                    <span>
                      {e.badge.name} · {e.tier.label}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
        {open && (
          <button
            type="button"
            onClick={() => setClosed(true)}
            aria-label="배지 알림 닫기"
            className="-m-1 flex min-h-12 min-w-12 shrink-0 items-center justify-center text-ink-sub"
          >
            ✕
          </button>
        )}
      </div>
    </div>
  );
}
