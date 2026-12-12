/** 로그인 사용자의 학습 기록을 서버에 보관하는 포트. 로그인 전이면 signedIn=false. */
import type { Progress } from "@/domain/progress";

export type StoredProgress = { signedIn: false } | { signedIn: true; progress: Progress | null };

export interface ProgressStore {
  load(): Promise<StoredProgress>;
  /** 저장 성공 여부. 로그인 전이거나 실패하면 false */
  save(p: Progress): Promise<boolean>;
}
