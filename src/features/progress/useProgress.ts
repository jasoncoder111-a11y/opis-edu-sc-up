"use client";
import { useSyncExternalStore } from "react";
import { emptyProgress, type Progress } from "@/domain/progress";
import { localProgressRepo } from "./localProgressRepo";

const repo = localProgressRepo;

export function useProgress(): [Progress, (p: Progress) => void] {
  const p = useSyncExternalStore(repo.subscribe, repo.load, () => emptyProgress);
  return [p, repo.save];
}

/** 사용자 기기 시간대 기준 오늘 날짜 (YYYY-MM-DD) */
export function localToday(): string {
  return new Date().toLocaleDateString("sv-SE");
}
