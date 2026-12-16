"use client";
import { useState } from "react";
import { describePlantFocus } from "@/domain/plantFocus";
import { PlantFocusPicker } from "@/features/onboarding/PlantFocusPicker";
import { useProgress } from "@/features/progress/useProgress";
import { Card } from "@/features/ui";

/** 나 > 설정 "내 노형 · 발전소" 카드 (05_UXUI 5.1-2): 현재 값 + [바꾸기](온보딩 2단계 화면을 다시 씀) + [선택 안 함] */
export function PlantFocusCard({ withEvents }: { withEvents: readonly string[] }) {
  const [progress, save] = useProgress();
  const [editing, setEditing] = useState(false);
  const current = describePlantFocus(progress.plantFocus);
  const noEvents = progress.plantFocus?.kind === "plant" && !withEvents.includes(progress.plantFocus.key);
  return (
    <Card>
      <h2 className="mb-2 font-semibold">내 노형 · 발전소</h2>
      <p>
        {current ? current.label : "선택 안 함"}
        {current?.sub && <span className="text-caption text-ink-sub"> · {current.sub}</span>}
      </p>
      {noEvents && (
        <p className="mt-1 text-caption text-ink-sub">이 발전소는 아직 공개 사건이 없어 같은 노형 사건을 보여드려요</p>
      )}
      <p className="mt-1 text-caption text-ink-sub">고르면 닮은 사건부터 보여드려요. 다른 노형 사건도 함께 나와요</p>
      {editing ? (
        <div className="mt-4 space-y-3">
          <PlantFocusPicker
            initial={progress.plantFocus}
            withEvents={withEvents}
            submitLabel="저장"
            onSubmit={(plantFocus) => {
              save({ ...progress, plantFocus });
              setEditing(false);
            }}
          />
          <button
            type="button"
            onClick={() => setEditing(false)}
            className="min-h-12 w-full rounded-button border border-line bg-surface font-semibold"
          >
            취소
          </button>
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="min-h-12 rounded-button border border-line bg-surface px-5 font-semibold"
          >
            바꾸기
          </button>
          {progress.plantFocus && (
            <button
              type="button"
              onClick={() => save({ ...progress, plantFocus: null })}
              className="min-h-12 rounded-button border border-line bg-surface px-5 font-semibold"
            >
              선택 안 함
            </button>
          )}
        </div>
      )}
    </Card>
  );
}
