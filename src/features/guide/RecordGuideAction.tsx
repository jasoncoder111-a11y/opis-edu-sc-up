"use client";
import { useEffect } from "react";
import { markDone, type GuideAction } from "@/domain/guide";
import { updateGuide } from "@/features/progress/useProgress";

/** 이 화면을 열면 "처음 5단계"(09 G3)의 해당 동작을 한 것으로 남긴다. 그리는 것은 없다 */
export function RecordGuideAction({ action }: { action: GuideAction }) {
  useEffect(() => {
    void updateGuide((g) => markDone(g, action));
  }, [action]);
  return null;
}
