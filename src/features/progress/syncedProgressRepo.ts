/**
 * Supabase 모드 ProgressRepo.
 * - 로그인 전: 브라우저 저장소(로컬 저장소)를 그대로 쓴다.
 * - 로그인 후: 서버 기록을 쓰고, 바꿀 때마다 서버에 저장한다.
 * - 서버에 기록이 없으면 로그인 전 체험 기록을 한 번 옮기고, 성공하면 브라우저 기록을 비운다.
 */
import { isEmptyProgress, type Progress } from "@/domain/progress";
import type { ProgressRepo } from "@/ports/progressRepo";
import type { StoredProgress } from "@/ports/progressStore";

export interface SyncDeps {
  local: ProgressRepo;
  clearLocal: () => void;
  fetch: () => Promise<StoredProgress>;
  store: (p: Progress) => Promise<boolean>;
}

export function createSyncedProgressRepo(deps: SyncDeps): ProgressRepo & { ready(): Promise<void> } {
  let mode: "loading" | "local" | "remote" = "loading";
  let remote: Progress | null = null;
  let started: Promise<void> | null = null;
  let saving: Promise<unknown> = Promise.resolve();
  let pending: Progress | null = null;
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach((l) => l());

  const flush = () => {
    saving = saving.then(async () => {
      const p = pending;
      pending = null;
      if (p) await deps.store(p).catch(() => false);
    });
    return saving;
  };

  const start = () => {
    started ??= (async () => {
      const stored = await deps.fetch().catch((): StoredProgress => ({ signedIn: false }));
      if (!stored.signedIn) {
        mode = "local";
        notify();
        return;
      }
      const local = deps.local.load();
      if (stored.progress) {
        remote = stored.progress;
      } else {
        remote = local;
        if (!isEmptyProgress(local) && (await deps.store(local).catch(() => false))) deps.clearLocal();
      }
      mode = "remote";
      notify();
    })();
    return started;
  };

  return {
    ready: start,
    load() {
      return mode === "remote" && remote ? remote : deps.local.load();
    },
    save(p) {
      if (mode === "remote") {
        remote = p;
        notify();
        pending = p;
        void flush();
      } else {
        deps.local.save(p);
      }
    },
    subscribe(listener) {
      listeners.add(listener);
      const off = deps.local.subscribe(listener);
      void start();
      return () => {
        listeners.delete(listener);
        off();
      };
    },
  };
}
