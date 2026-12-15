"use client";
import { useMascotEnabled } from "@/features/mascot/Woongzzi";
import { writeMascotEnabled } from "./mascotPref";

/** 나 > 설정: 캐릭터 보이기 켜기/끄기 (기본 켜짐, 이 기기에만 저장). 끄면 모든 웅찌가 사라지고 문구만 남는다 */
export function MascotToggle() {
  const on = useMascotEnabled();
  return (
    <div className="flex items-center justify-between gap-3">
      <div>
        <p id="mascot-toggle-label">캐릭터 보이기</p>
        <p className="text-caption text-ink-sub">화면 곳곳의 웅찌. 끄면 문구만 남아요. 이 기기에만 저장돼요</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-labelledby="mascot-toggle-label"
        onClick={() => writeMascotEnabled(!on)}
        className="flex min-h-12 min-w-12 shrink-0 items-center justify-center"
      >
        <span
          aria-hidden
          className={`relative h-7 w-12 rounded-chip transition-colors duration-200 ${on ? "bg-primary" : "bg-line"}`}
        >
          <span
            className={`absolute top-1 left-1 h-5 w-5 rounded-full bg-white shadow-card transition-transform duration-200 ease-out ${
              on ? "translate-x-5" : ""
            }`}
          />
        </span>
      </button>
    </div>
  );
}
