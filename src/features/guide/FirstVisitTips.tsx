"use client";
import { useEffect, useId, useRef, useState } from "react";
import { markSeen, tipsToShow, type TipScreen } from "@/domain/guide";
import { updateGuide, useProgress, useProgressReady } from "@/features/progress/useProgress";
import { GUIDE_TIPS } from "./steps";

/**
 * 화면별 첫 방문 안내 말풍선 (09 G2, T9.4). 첫 실행을 끝낸 뒤 그 화면에 처음 들어갔을 때만, 1~3개를 차례로 보인다.
 * - 화면 아래에 뜨는 말풍선 + 가리키는 요소(`data-guide`)에 테두리 강조·화면 가운데로 스크롤.
 *   요소 위에 겹쳐 띄우지 않아 글자 크기 3단계·좁은 화면에서도 깨지지 않는다. 투어 라이브러리 없음(09 5절)
 * - 열리면 말풍선으로 포커스를 옮기고, Esc·[건너뛰기]로 한 번에 닫는다. 바뀌는 문장은 라이브 영역으로 읽힌다
 * - 모달이 아니다: 말풍선을 띄운 채로 안내한 요소를 바로 눌러 볼 수 있다("눌러 보세요")
 * - 닫으면(마지막 [알겠어요]·[건너뛰기]·Esc) 이 화면을 본 것으로 저장해 다시 띄우지 않는다
 * - 움직임은 등장 1회(animate-reward-rise), 모션 줄이기면 없음(globals.css). 웅찌는 두지 않는다(한 화면 하나, 판단 화면 금지)
 */
export function FirstVisitTips({ screen, aboveNav = true }: { screen: TipScreen; aboveNav?: boolean }) {
  const [progress] = useProgress();
  const ready = useProgressReady();
  const [index, setIndex] = useState(0);
  const [closed, setClosed] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const textId = useId();
  const tips = tipsToShow(progress.guide, screen, GUIDE_TIPS[screen]);
  const open = ready && !closed && tips.length > 0;
  const tip = open ? tips[Math.min(index, tips.length - 1)] : null;
  const last = index >= tips.length - 1;

  // 가리키는 요소 강조 + 화면 가운데로 (모션 줄이기면 바로 이동).
  // 서버에서 늦게 오는 부분(Suspense)에 있으면 잠시(최대 3초) 기다렸다가 가리킨다
  useEffect(() => {
    if (!tip) return;
    let target: HTMLElement | null = null;
    let tries = 0;
    const point = () => {
      target = document.querySelector<HTMLElement>(`[data-guide="${tip.target}"]`);
      if (!target) return ++tries >= 15;
      target.setAttribute("data-guide-active", "");
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      target.scrollIntoView({ block: "center", behavior: reduce ? "auto" : "smooth" });
      return true;
    };
    const timer = point() ? undefined : window.setInterval(() => point() && window.clearInterval(timer), 200);
    return () => {
      window.clearInterval(timer);
      target?.removeAttribute("data-guide-active");
    };
  }, [tip]);

  // 열리면 말풍선으로 포커스. Esc로 닫는다(다른 시트가 열려 있으면 그 시트가 먼저 닫힌다)
  useEffect(() => {
    if (!open) return;
    box.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || document.querySelector("dialog[open]")) return;
      setClosed(true);
      void updateGuide((g) => markSeen(g, screen));
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, screen]);

  if (!tip) return null;
  const close = () => {
    setClosed(true);
    void updateGuide((g) => markSeen(g, screen));
  };

  return (
    <>
      {/* 말풍선이 화면 아래를 가리므로, 맨 아래 내용도 말풍선 위로 올려 볼 수 있게 자리를 둔다 */}
      <div aria-hidden className="h-44" />
      <div
        className={`pointer-events-none fixed inset-x-0 z-40 mx-auto w-full max-w-xl px-4 ${
          aboveNav ? "bottom-[calc(4rem+env(safe-area-inset-bottom))]" : "bottom-[max(1rem,env(safe-area-inset-bottom))]"
        }`}
      >
        <div
          ref={box}
          role="dialog"
          aria-label="처음 안내"
          aria-describedby={textId}
          tabIndex={-1}
          data-guide-tip={screen}
          className="pointer-events-auto animate-reward-rise rounded-card border-2 border-primary bg-surface p-4 text-left shadow-card outline-none"
        >
          <p className="text-caption text-ink-sub">
            처음 안내 · {index + 1} / {tips.length}
          </p>
          <p id={textId} aria-live="polite" className="mt-1 font-semibold">
            {tip.text}
          </p>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={close}
              className="min-h-12 flex-1 rounded-button border border-line bg-surface px-3 font-semibold text-ink-sub"
            >
              건너뛰기
            </button>
            <button
              type="button"
              onClick={() => (last ? close() : setIndex(index + 1))}
              className="min-h-12 flex-1 rounded-button bg-primary px-3 font-semibold text-on-primary"
            >
              {last ? "알겠어요" : "다음 안내"}
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
