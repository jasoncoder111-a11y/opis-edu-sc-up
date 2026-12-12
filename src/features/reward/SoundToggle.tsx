"use client";
import { previewSound } from "./feedback";
import { useSoundEnabled } from "./hooks";
import { writeSoundEnabled } from "./soundPref";

/** 나 > 설정: 효과음 켜기/끄기 (기본 꺼짐, 이 기기에만 저장) */
export function SoundToggle() {
  const on = useSoundEnabled();
  const toggle = () => {
    writeSoundEnabled(!on);
    if (!on) previewSound();
  };
  return (
    <div className="flex items-center justify-between gap-3">
      <div>
        <p id="sound-toggle-label">효과음</p>
        <p className="text-caption text-ink-sub">선택·완료 때 짧은 소리. 이 기기에만 저장돼요</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-labelledby="sound-toggle-label"
        onClick={toggle}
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
