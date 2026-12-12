"use server";
/** 클라이언트 진도 저장소가 부르는 서버 함수. 로컬 모드·로그인 전이면 signedIn=false. */
import type { Progress } from "@/domain/progress";
import type { StoredProgress } from "@/ports/progressStore";
import { progressStore } from "@/composition.server";

export async function fetchProgress(): Promise<StoredProgress> {
  if (!progressStore) return { signedIn: false };
  try {
    return await progressStore.load();
  } catch {
    return { signedIn: false };
  }
}

export async function storeProgress(p: Progress): Promise<boolean> {
  if (!progressStore) return false;
  return progressStore.save(p);
}
