"use client";
import { useLayoutEffect, useSyncExternalStore } from "react";
import { applyFontSize, DEFAULT_FONT_SIZE, FONT_SIZES, readFontSize, subscribeFontSize, writeFontSize } from "./fontSizePref";

/** 나 > 설정: 글자 크기 3단계 (이 기기에만 저장). 네이티브 라디오 묶음이라 키보드·스크린리더가 그대로 동작한다. */
export function FontSizePicker() {
  const current = useSyncExternalStore(subscribeFontSize, () => readFontSize(), () => DEFAULT_FONT_SIZE);
  // 개발 모드 Strict Mode 재마운트가 <html> 속성을 지우므로 다시 적용 (운영에서는 변화 없음)
  useLayoutEffect(() => applyFontSize(readFontSize()), []);
  return (
    <fieldset>
      <legend>글자 크기</legend>
      <p className="text-caption text-ink-sub">앱 전체 글자가 함께 커져요. 이 기기에만 저장돼요</p>
      <div className="mt-2 grid grid-cols-3 gap-2">
        {FONT_SIZES.map((s) => (
          <label
            key={s.value}
            className="flex min-h-12 cursor-pointer items-center justify-center rounded-button border border-line px-2 text-center has-[:checked]:border-primary has-[:checked]:bg-primary-soft has-[:checked]:font-semibold has-[:checked]:text-primary has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-primary"
          >
            <input
              type="radio"
              name="font-size"
              value={s.value}
              checked={current === s.value}
              onChange={() => writeFontSize(s.value)}
              className="sr-only"
            />
            {s.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
