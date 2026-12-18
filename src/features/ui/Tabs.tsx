"use client";
import { useId, useRef, useState, type ReactNode } from "react";
import { tabIndexAfterKey } from "./tabKeys";

export interface TabItem {
  id: string;
  label: string;
  content: ReactNode;
  /** 첫 방문 안내(09 G2)가 이 탭을 가리킬 때 data-guide 값 */
  guide?: string;
}

/**
 * 접근 가능한 탭 (role=tablist/tab/tabpanel, 키보드 ←/→·Home/End).
 * 서버에서 만든 패널을 모두 그려 두고 고른 것만 보인다 (전환 시 로딩 없음, UX 1절 가벼움).
 */
export function Tabs({ label, tabs }: { label: string; tabs: TabItem[] }) {
  const [active, setActive] = useState(0);
  const base = useId();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);

  const select = (i: number) => {
    setActive(i);
    refs.current[i]?.focus();
  };

  return (
    <div>
      <div
        role="tablist"
        aria-label={label}
        className="sticky top-0 z-10 -mx-4 flex overflow-x-auto border-b border-line bg-bg px-4"
        onKeyDown={(e) => {
          const next = tabIndexAfterKey(e.key, active, tabs.length);
          if (next === null) return;
          e.preventDefault();
          select(next);
        }}
      >
        {tabs.map((t, i) => {
          const selected = i === active;
          return (
            <button
              key={t.id}
              ref={(el) => {
                refs.current[i] = el;
              }}
              type="button"
              role="tab"
              data-guide={t.guide}
              id={`${base}-tab-${t.id}`}
              aria-selected={selected}
              aria-controls={`${base}-panel-${t.id}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => setActive(i)}
              className={`min-h-11 flex-1 whitespace-nowrap border-b-2 px-2 text-sm ${
                selected ? "border-primary font-semibold text-primary" : "border-transparent text-ink-sub"
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </div>
      {tabs.map((t, i) => (
        <div
          key={t.id}
          role="tabpanel"
          id={`${base}-panel-${t.id}`}
          aria-labelledby={`${base}-tab-${t.id}`}
          hidden={i !== active}
          tabIndex={0}
          className="space-y-4 pt-4"
        >
          {t.content}
        </div>
      ))}
    </div>
  );
}
