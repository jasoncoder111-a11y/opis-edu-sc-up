"use client";
import Link from "next/link";
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import type { CompletionOutcome } from "@/domain/progress";
import type { CardArtInput } from "@/domain/cardArt";
import type { MascotPlacement } from "@/domain/mascot";
import { MascotSlot } from "@/features/mascot/Woongzzi";
import { CardArt } from "@/features/collection/CardArt";
import { useCountUp } from "@/features/reward/hooks";
import { Card, SampleLabel } from "@/features/ui";

/** 순서대로 나타나도록 지연(ms)을 준다. 모션 줄이기 설정이면 globals.css 규칙이 지연을 없앤다 */
const delay = (ms: number): CSSProperties => ({ animationDelay: `${ms}ms` });

const XP_START_MS = 250;
const CARD_FLIP_MS = 700;
/** 카드가 다 뒤집힌 뒤 희귀 카드 빛 효과 */
const RARE_SHINE_MS = CARD_FLIP_MS + 550;
const DETAILS_MS = 650;
const LESSON_STEP_MS = 90;

/**
 * 시나리오 완료 화면 (05_UXUI 5.5): XP 카운트업 → 도감 카드 뒤집기(희귀는 빛 1회) → 원인 사슬 → 교훈 순서로 나타난다.
 * 놀이 요소는 보상 순간에만, 사건 내용(원인 사슬·교훈)은 장식 없이 차분하게.
 */
export function CompletionScreen({
  total,
  found,
  outcome,
  rare,
  card,
  causeChain,
  lessons,
  label,
  levelUp,
  ask,
  recommend,
  mascot = null,
}: {
  total: number;
  found: number;
  outcome: CompletionOutcome | null;
  rare: boolean;
  /** 도감 카드 앞면: 제목 + 절차 생성 그림 (도감 그리드와 같은 그림) */
  card: CardArtInput & { title: string };
  causeChain: string[];
  lessons: string[];
  /** AI 라벨("사람 검수"/"예시 · 미검수") + ⓘ 출처 패널. 없으면 "예시 · 미검수" */
  label?: ReactNode;
  /**
   * [레벨업 슬롯] 레벨·배지(domain/gamification)가 붙으면 여기에 레벨업 알림을 넘긴다.
   * XP 바로 아래에 그대로 렌더링만 한다. 지금은 비어 있음.
   */
  levelUp?: ReactNode;
  /** AI 조사관에게 묻기 (F-RAG-01). 시뮬레이션을 마친 뒤에만 둔다 (장면 중에는 사후편향 방지) */
  ask?: ReactNode;
  /** 동료에게 추천 (T5.6, `RecommendButton`). 노트·홈 버튼 바로 위 */
  recommend?: ReactNode;
  /** 웅찌 (점프하기, 희귀 카드는 감동). XP·카드 연출과 겹치지 않게 맨 위 축하 자리에 */
  mascot?: MascotPlacement | null;
}) {
  return (
    <div className="space-y-5 text-center">
      {/* 웅찌는 🎉 옆 작은 포인트. 없어도(설정 끔·비로그인) 🎉와 문구만으로 화면이 성립한다 */}
      <div className="flex items-end justify-center gap-2">
        <p className="animate-reward-pop text-5xl" aria-hidden>
          🎉
        </p>
        <MascotSlot placement={mascot} />
      </div>
      <h1 className="animate-reward-rise text-display" style={delay(80)}>
        {total}개 장면 중 {found}개를 짚었어요
      </h1>
      {outcome && <XpGain xp={outcome.xpGained} />}
      {levelUp}
      {outcome?.newCard && <NewCard card={card} rare={rare} />}
      {outcome?.usedRestToken && <p className="text-caption text-ink-sub">휴식권 1개 사용됨</p>}
      <div className="animate-reward-rise" style={delay(DETAILS_MS)}>
        <Card className="text-left">
          <h2 className="mb-2 font-semibold">원인 사슬</h2>
          <ol className="space-y-1">
            {causeChain.map((c, i) => (
              <li key={i}>
                {i > 0 && <span className="text-ink-sub">↓ </span>}
                {c}
              </li>
            ))}
          </ol>
        </Card>
      </div>
      <Card className="text-left">
        <h2 className="mb-2 font-semibold">핵심 교훈</h2>
        <ul className="list-disc space-y-1 pl-5">
          {lessons.map((l, i) => (
            <li key={i} className="animate-reward-rise" style={delay(DETAILS_MS + 100 + i * LESSON_STEP_MS)}>
              {l}
            </li>
          ))}
        </ul>
      </Card>
      <div className="flex justify-center">{label ?? <SampleLabel />}</div>
      {ask}
      {recommend}
      <div className="flex gap-3">
        <Link
          href="/me"
          className="flex min-h-12 flex-1 items-center justify-center rounded-button border border-line bg-surface"
        >
          노트 보기
        </Link>
        <Link
          href="/"
          className="flex min-h-12 flex-1 items-center justify-center rounded-button bg-primary font-semibold text-on-primary"
        >
          홈
        </Link>
      </div>
    </div>
  );
}

/** +N XP 카운트업. 화면에는 움직이는 숫자, 스크린리더에는 최종값만 한 번 읽힌다 */
export function XpGain({ xp }: { xp: number }) {
  const shown = useCountUp(xp, { delayMs: XP_START_MS });
  // 완료 화면과 함께 생긴 라이브 영역은 처음 내용을 읽지 않는 스크린리더가 있어, 빈 채로 두었다가 채운다 (T8.2)
  const [announce, setAnnounce] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setAnnounce(true), XP_START_MS);
    return () => clearTimeout(t);
  }, []);
  return (
    <div className="animate-reward-pop" style={delay(XP_START_MS - 100)}>
      <p className="text-title text-green-700 tabular-nums dark:text-green-300" aria-hidden>
        +{shown} XP
      </p>
      <p className="sr-only" role="status">
        {announce && `경험치 ${xp}점을 얻었어요`}
      </p>
    </div>
  );
}

/** 도감 카드 뒤집기: 뒷면 → 앞면. 뒷면은 장식이라 보조기기에서 숨긴다 */
function NewCard({ card, rare }: { card: CardArtInput & { title: string }; rare: boolean }) {
  return (
    <div className="mx-auto w-full perspective-[800px]">
      <div className="grid animate-reward-flip transform-3d" style={delay(CARD_FLIP_MS)}>
        <div
          aria-hidden
          className="col-start-1 row-start-1 flex items-center justify-center rounded-card border border-line bg-primary-soft text-title text-primary rotate-y-180 backface-hidden"
        >
          OPIS
        </div>
        <div
          className={`col-start-1 row-start-1 flex items-stretch overflow-hidden rounded-card bg-surface text-left shadow-card backface-hidden ${
            rare ? "reward-rare border-2 border-rare" : "border border-line"
          }`}
          style={{ "--reward-delay": `${RARE_SHINE_MS}ms` } as CSSProperties}
        >
          {/* 제목이 바로 옆에 있어 그림은 장식으로 둔다 */}
          <CardArt event={card} className="aspect-[4/3] w-28 shrink-0" />
          <div className="min-w-0 flex-1 p-3">
            <p className="text-caption text-ink-sub">{rare ? "새 도감 카드! · 희귀" : "새 도감 카드!"}</p>
            <p className="font-semibold">{card.title}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
