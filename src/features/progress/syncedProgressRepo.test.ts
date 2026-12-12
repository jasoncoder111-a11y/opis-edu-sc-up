import { describe, expect, it, vi } from "vitest";
import { emptyProgress, isEmptyProgress, type Progress } from "@/domain/progress";
import type { ProgressRepo } from "@/ports/progressRepo";
import type { StoredProgress } from "@/ports/progressStore";
import { createSyncedProgressRepo } from "./syncedProgressRepo";

function memoryRepo(initial: Progress): ProgressRepo & { value: Progress } {
  const r = {
    value: initial,
    load: () => r.value,
    save: (p: Progress) => {
      r.value = p;
    },
    subscribe: () => () => {},
  };
  return r;
}

const played: Progress = { ...emptyProgress, xp: 30, completedScenarios: ["s1"] };

function setup(stored: StoredProgress, local = emptyProgress, storeOk = true) {
  const localRepo = memoryRepo(local);
  const store = vi.fn(async () => storeOk);
  const clearLocal = vi.fn(() => {
    localRepo.value = emptyProgress;
  });
  const repo = createSyncedProgressRepo({ local: localRepo, clearLocal, fetch: async () => stored, store });
  return { repo, localRepo, store, clearLocal };
}

describe("createSyncedProgressRepo", () => {
  it("로그인 전이면 브라우저 기록을 그대로 쓴다", async () => {
    const { repo, localRepo, store } = setup({ signedIn: false }, played);
    await repo.ready();
    expect(repo.load()).toEqual(played);
    repo.save({ ...played, xp: 40 });
    expect(localRepo.value.xp).toBe(40);
    expect(store).not.toHaveBeenCalled();
  });

  it("서버 기록이 있으면 서버 기록을 쓰고, 바꾸면 서버에 저장한다", async () => {
    const server: Progress = { ...emptyProgress, xp: 100 };
    const { repo, store, localRepo } = setup({ signedIn: true, progress: server }, played);
    await repo.ready();
    expect(repo.load().xp).toBe(100);
    repo.save({ ...server, xp: 110 });
    expect(repo.load().xp).toBe(110);
    await vi.waitFor(() => expect(store).toHaveBeenCalledWith({ ...server, xp: 110 }));
    expect(localRepo.value).toEqual(played);
  });

  it("서버 기록이 없으면 체험 기록을 한 번 옮기고 브라우저 기록을 비운다", async () => {
    const { repo, store, clearLocal } = setup({ signedIn: true, progress: null }, played);
    await repo.ready();
    expect(store).toHaveBeenCalledWith(played);
    expect(clearLocal).toHaveBeenCalled();
    expect(repo.load()).toEqual(played);
  });

  it("옮기기에 실패하면 브라우저 기록을 지우지 않는다", async () => {
    const { repo, clearLocal, localRepo } = setup({ signedIn: true, progress: null }, played, false);
    await repo.ready();
    expect(clearLocal).not.toHaveBeenCalled();
    expect(localRepo.value).toEqual(played);
  });

  it("체험 기록이 비어 있으면 아무것도 옮기지 않는다", async () => {
    const { repo, store } = setup({ signedIn: true, progress: null });
    await repo.ready();
    expect(store).not.toHaveBeenCalled();
    expect(isEmptyProgress(repo.load())).toBe(true);
  });
});
