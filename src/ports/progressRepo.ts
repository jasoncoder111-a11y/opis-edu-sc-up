/** 학습 기록 저장 포트. 로컬 모드는 브라우저 저장소, 이후 Supabase(attempts·xp_ledger 등). */
import type { Progress } from "@/domain/progress";

export interface ProgressRepo {
  load(): Progress;
  save(p: Progress): void;
  subscribe(listener: () => void): () => void;
}
