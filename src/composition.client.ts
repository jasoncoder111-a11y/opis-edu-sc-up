/**
 * 브라우저용 조립 지점 (T8.5). 클라이언트 컴포넌트가 쓰는 포트 구현만 여기서 고른다.
 * composition.ts는 사건 JSON을 함께 실어 클라이언트 번들이 커지므로 따로 둔다.
 * 서버 전용 모듈(세션·키)은 import하지 않는다 — 서버 일은 "use server" 액션으로만 부른다.
 */
import { supabasePublicEnv } from "@/adapters/supabase/env";
import { clearLocalProgress, localProgressRepo } from "@/features/progress/localProgressRepo";
import { fetchProgress, storeProgress } from "@/features/progress/progressActions";
import { createSyncedProgressRepo } from "@/features/progress/syncedProgressRepo";
import type { ProgressRepo } from "@/ports/progressRepo";

/** 학습 진도. 공개 설정값이 있으면(Supabase 모드) 로그인 사용자 기록을 서버에 저장한다 */
export const progressRepo: ProgressRepo = supabasePublicEnv()
  ? createSyncedProgressRepo({
      local: localProgressRepo,
      clearLocal: clearLocalProgress,
      fetch: fetchProgress,
      store: storeProgress,
    })
  : localProgressRepo;
