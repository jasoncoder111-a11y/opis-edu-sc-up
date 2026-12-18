"use client";
import Link from "next/link";
import { CHECKLIST_STEPS, markSeen, type ChecklistView } from "@/domain/guide";
import type { MascotPlacement } from "@/domain/mascot";
import { MascotSlot } from "@/features/mascot/Woongzzi";
import { updateGuide } from "@/features/progress/useProgress";
import { Card } from "@/features/ui";
import { CHECKLIST_COPY, CHECKLIST_DONE_TEXT } from "./steps";

const hide = () => void updateGuide((g) => markSeen(g, "checklist"));

/**
 * 홈 "처음 5단계" 따라 하기 카드 (09 G3, T9.5). 해당 동작을 하면 자동으로 체크된다(판정은 domain/guide `checklistView`).
 * 안 한 단계는 해 볼 수 있는 곳으로 가는 링크. 마감·손실 문구 없음, [숨기기] 한 번으로 끈다(05_UXUI 7-2).
 * 다 끝내면 카드 대신 짧은 완료 안내 1회(웅찌 에너지 폭발) — [확인]을 누르면 다시 보이지 않는다.
 */
export function GuideChecklist({ view, mascot }: { view: ChecklistView; mascot: MascotPlacement | null }) {
  if (view.kind === "hidden") return null;
  if (view.kind === "complete") {
    return (
      <Card className="flex items-center gap-3">
        <MascotSlot placement={mascot} />
        <p role="status" className="min-w-0 flex-1 font-semibold">
          {CHECKLIST_DONE_TEXT}
        </p>
        <button
          type="button"
          onClick={hide}
          className="min-h-12 shrink-0 rounded-button border border-line bg-surface px-4 font-semibold"
        >
          확인
        </button>
      </Card>
    );
  }
  return (
    <Card>
      <section aria-labelledby="guide-checklist-title">
        <div className="flex items-baseline justify-between gap-3">
          <h2 id="guide-checklist-title" className="font-semibold">
            처음 5단계
          </h2>
          <p className="text-caption text-ink-sub">
            {view.count} / {CHECKLIST_STEPS.length}
          </p>
        </div>
        <p className="text-caption text-ink-sub">해 보면 저절로 체크돼요</p>
        <ol className="mt-2 space-y-1">
          {CHECKLIST_STEPS.map((step, i) => {
            const done = view.done[step];
            const { label, href } = CHECKLIST_COPY[step];
            const mark = (
              <span aria-hidden className={`w-6 shrink-0 text-center ${done ? "text-primary" : "text-ink-sub"}`}>
                {done ? "✓" : i + 1}
              </span>
            );
            return (
              <li key={step}>
                {done ? (
                  <p className="flex min-h-11 items-center gap-2 text-ink-sub">
                    {mark}
                    <span>
                      {label}
                      <span className="sr-only"> 완료</span>
                    </span>
                  </p>
                ) : (
                  <Link
                    href={href}
                    className={`flex min-h-11 items-center gap-2 ${step === view.next ? "font-semibold text-primary" : ""}`}
                  >
                    {mark}
                    <span>{label}</span>
                    <span aria-hidden className="ml-auto text-ink-sub">
                      ›
                    </span>
                  </Link>
                )}
              </li>
            );
          })}
        </ol>
        <div className="mt-2 flex justify-end">
          <button type="button" onClick={hide} className="min-h-11 px-2 text-caption text-ink-sub">
            숨기기
          </button>
        </div>
      </section>
    </Card>
  );
}
