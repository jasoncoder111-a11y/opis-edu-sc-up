"use client";
import { useSyncExternalStore } from "react";
import { emptyProgress, type Progress } from "@/domain/progress";
import { supabasePublicEnv } from "@/adapters/supabase/env";
import type { ProgressRepo } from "@/ports/progressRepo";
import { clearLocalProgress, localProgressRepo } from "./localProgressRepo";
import { fetchProgress, storeProgress } from "./progressActions";
import { createSyncedProgressRepo } from "./syncedProgressRepo";

// 공개 설정값이 있으면(Supabase 모드) 로그인 사용자 기록을 서버에 저장한다.
const repo: ProgressRepo = supabasePublicEnv()
  ? createSyncedProgressRepo({
      local: localProgressRepo,
      clearLocal: clearLocalProgress,
      fetch: fetchProgress,
      store: storeProgress,
    })
  : localProgressRepo;

export function useProgress(): [Progress, (p: Progress) => void] {
  const p = useSyncExternalStore(repo.subscribe, repo.load, () => emptyProgress);
  return [p, repo.save];
}

/** 사용자 기기 시간대 기준 오늘 날짜 (YYYY-MM-DD) */
export function localToday(): string {
  return new Date().toLocaleDateString("sv-SE");
}
