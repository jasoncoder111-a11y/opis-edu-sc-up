"use client";
import { useSyncExternalStore } from "react";
import { emptyProgress, type Progress } from "@/domain/progress";
import { progressRepo as repo } from "@/composition.client";

export function useProgress(): [Progress, (p: Progress) => void] {
  const p = useSyncExternalStore(repo.subscribe, repo.load, () => emptyProgress);
  return [p, repo.save];
}
