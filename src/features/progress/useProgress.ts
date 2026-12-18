"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import type { GuideState } from "@/domain/guide";
import { emptyProgress, type Progress } from "@/domain/progress";
// 예외(T8.5): 클라이언트에서 모드(공개 설정값 유무)만 읽는다. composition.ts는 사건 JSON을 함께 실어 클라이언트 번들이 커져서 쓰지 않는다
// eslint-disable-next-line no-restricted-imports
import { supabasePublicEnv } from "@/adapters/supabase/env";
import type { ProgressRepo } from "@/ports/progressRepo";
import { clearLocalProgress, localProgressRepo } from "./localProgressRepo";
import { fetchProgress, storeProgress } from "./progressActions";
import { createSyncedProgressRepo } from "./syncedProgressRepo";

// 공개 설정값이 있으면(Supabase 모드) 로그인 사용자 기록을 서버에 저장한다.
const synced = supabasePublicEnv()
  ? createSyncedProgressRepo({
      local: localProgressRepo,
      clearLocal: clearLocalProgress,
      fetch: fetchProgress,
      store: storeProgress,
    })
  : null;
const repo: ProgressRepo = synced ?? localProgressRepo;
/** 로그인 사용자 진도가 서버에서 도착했는지(로컬 모드는 바로) */
const whenReady = (): Promise<void> => synced?.ready() ?? Promise.resolve();

export function useProgress(): [Progress, (p: Progress) => void] {
  const p = useSyncExternalStore(repo.subscribe, repo.load, () => emptyProgress);
  return [p, repo.save];
}

/**
 * 진도를 다 불러왔는지. 첫 방문 안내·5단계 카드(09 G2·G3)는 이 값이 true일 때만 띄운다 —
 * 로그인 사용자 진도는 서버에서 늦게 오므로, 그 전에 띄우면 이미 본 사람에게 다시 보인다.
 */
export function useProgressReady(): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let live = true;
    void whenReady().then(() => {
      if (live) setReady(true);
    });
    return () => {
      live = false;
    };
  }, []);
  return ready;
}

/**
 * 가이드 기록(본 안내·해 본 동작)을 바꾼다. 화면이 들고 있는 값 대신 저장소의 최신 진도를 읽어 고치므로
 * 비동기 응답 뒤(AI 조사관)에 불러도 다른 기록을 덮지 않는다. 바뀐 게 없으면 저장하지 않는다.
 */
export async function updateGuide(change: (g: GuideState) => GuideState): Promise<void> {
  await whenReady();
  const current = repo.load();
  const guide = change(current.guide);
  if (guide !== current.guide) repo.save({ ...current, guide });
}

/** 사용자 기기 시간대 기준 오늘 날짜 (YYYY-MM-DD) */
export function localToday(): string {
  return new Date().toLocaleDateString("sv-SE");
}
