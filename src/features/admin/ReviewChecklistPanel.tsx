"use client";

import { useId, useState } from "react";
import { checklistFor, type ChecklistKind } from "@/domain/reviewGuide";

/**
 * 검수 체크리스트 접이식 패널 (T9.7, 09 G6). 검수 상세 화면 위쪽에 둔다.
 * 체크는 이 화면을 보는 동안만 기억하는 개인 확인용이다(서버·DB에 저장하지 않고, 게시를 막지 않는다).
 */
export function ReviewChecklistPanel({ kind }: { kind: ChecklistKind }) {
  const items = checklistFor(kind);
  const [done, setDone] = useState<ReadonlySet<string>>(new Set());
  const base = useId();
  const toggle = (id: string) =>
    setDone((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  return (
    <details className="rounded-card border border-line bg-surface shadow-card" data-testid="review-checklist">
      <summary className="flex min-h-12 cursor-pointer items-center justify-between gap-2 px-4 py-2 font-semibold">
        <span>검수 체크리스트</span>
        <span className="text-caption font-normal text-ink-sub" aria-live="polite">
          {done.size}/{items.length} 확인
        </span>
      </summary>
      <div className="border-t border-line px-4 py-3">
        <p className="mb-2 text-caption text-ink-sub">확인한 것에 표시해 두세요. 표시는 이 화면에서만 기억하고, 게시를 막지 않아요.</p>
        <ul className="space-y-1">
          {items.map((it) => {
            const inputId = `${base}-${it.id}`;
            return (
              <li key={it.id}>
                <label htmlFor={inputId} className="flex min-h-12 cursor-pointer items-start gap-3 rounded-card py-2">
                  <input
                    id={inputId}
                    type="checkbox"
                    checked={done.has(it.id)}
                    onChange={() => toggle(it.id)}
                    className="mt-0.5 size-5 shrink-0 accent-primary"
                  />
                  <span>
                    <span className="block">{it.text}</span>
                    <span className="block text-caption text-ink-sub">{it.hint}</span>
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
      </div>
    </details>
  );
}
