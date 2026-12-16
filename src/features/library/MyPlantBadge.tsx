"use client";
import { isMyPlantEvent } from "@/domain/focusOrder";
import { useProgress } from "@/features/progress/useProgress";
import { Chip } from "@/features/ui";

/** 사건 상세 머리말 "내 발전소 사건" 배지 (T3.18, docs/13 5.3절). 발전소를 골랐고 그 발전소 호기 사건일 때만, 글자로 */
export function MyPlantBadge({ unit }: { unit: string }) {
  const [progress] = useProgress();
  if (!isMyPlantEvent(unit, progress.plantFocus)) return null;
  return <Chip>내 발전소 사건</Chip>;
}
