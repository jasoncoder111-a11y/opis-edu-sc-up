"use client";
import { useEffect, useState } from "react";
import type { LevelInfo } from "@/domain/gamification/level";

/** XP 카운트업(250ms 시작) 뒤, 카드 뒤집기(700ms) 앞에 나타난다 */
const SHOW_MS = 450;

/**
 * 완료 화면 레벨업 알림 (CompletionScreen의 levelUp 슬롯). 한 번에 오른 가장 높은 레벨 하나만, 이 기기에서 1회(levelUpSeen).
 * 모션은 CSS(animate-reward-rise)만, 모션 줄이기면 globals.css 규칙이 없앤다. 효과음·진동은 완료 신호로 이미 나가 따로 내지 않는다.
 * 웅찌는 두지 않는다 — 완료 화면에 이미 하나 있다(05_UXUI 6-1 한 화면에 하나, T10.5).
 * 스크린리더: 화면과 함께 생긴 라이브 영역은 처음 내용을 읽지 않는 경우가 있어 빈 채로 두었다가 채운다 (XpGain과 같음, T8.2).
 */
export function LevelUpNotice({ level }: { level: LevelInfo }) {
  const [announce, setAnnounce] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setAnnounce(true), SHOW_MS);
    return () => clearTimeout(t);
  }, []);
  return (
    <div className="animate-reward-rise" style={{ animationDelay: `${SHOW_MS}ms` }}>
      <div aria-hidden className="mx-auto inline-flex flex-col items-center rounded-card bg-xp/15 px-5 py-2">
        <span className="text-caption font-semibold text-green-800 dark:text-green-300">레벨이 올랐어요</span>
        <span className="text-title text-green-800 dark:text-green-300">
          Lv.{level.level} {level.name}
        </span>
      </div>
      <p className="sr-only" role="status">
        {announce && `레벨이 올랐어요: 레벨 ${level.level}, ${level.name}`}
      </p>
    </div>
  );
}
