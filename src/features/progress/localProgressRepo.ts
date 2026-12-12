/** 로컬 모드 ProgressRepo: 브라우저 localStorage에 저장 (Supabase 연결 전 체험용). */
import { emptyProgress, normalizeProgress, type Progress } from "@/domain/progress";
import type { ProgressRepo } from "@/ports/progressRepo";

const KEY = "opis-edu:progress:v1";
const listeners = new Set<() => void>();
let cachedRaw: string | null | undefined;
let cached: Progress = emptyProgress;

function read(): Progress {
  if (typeof window === "undefined") return emptyProgress;
  const raw = window.localStorage.getItem(KEY);
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    try {
      cached = raw ? normalizeProgress(JSON.parse(raw)) : emptyProgress;
    } catch {
      cached = emptyProgress;
    }
  }
  return cached;
}

/** 브라우저에 남은 체험 기록을 지운다 (서버로 옮긴 뒤) */
export function clearLocalProgress() {
  window.localStorage.removeItem(KEY);
  listeners.forEach((l) => l());
}

export const localProgressRepo: ProgressRepo = {
  load: read,
  save(p) {
    window.localStorage.setItem(KEY, JSON.stringify(p));
    listeners.forEach((l) => l());
  },
  subscribe(listener) {
    listeners.add(listener);
    const onStorage = (e: StorageEvent) => e.key === KEY && listener();
    window.addEventListener("storage", onStorage);
    return () => {
      listeners.delete(listener);
      window.removeEventListener("storage", onStorage);
    };
  },
};
