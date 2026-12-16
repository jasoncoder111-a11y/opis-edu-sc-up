import { afterEach, describe, expect, it, vi } from "vitest";

const client = vi.hoisted(() => ({ current: null as unknown }));
vi.mock("./server", () => ({ createSupabaseServer: async () => client.current }));

import { emptyProgress, type Progress } from "@/domain/progress";
import { supabaseProgressStore } from "./progress";

const USER = "00000000-0000-0000-0000-0000000000b1";

/** profiles update 결과를 차례로 돌려주는 가짜 클라이언트 */
function fake(profileErrors: ({ code: string; message: string } | null)[]) {
  const updates: Record<string, unknown>[] = [];
  const from = vi.fn((table: string) => {
    if (table === "learner_progress") return { upsert: async () => ({ error: null }) };
    return {
      update: (row: Record<string, unknown>) => {
        updates.push(row);
        return { eq: async () => ({ error: profileErrors.shift() ?? null }) };
      },
    };
  });
  client.current = { auth: { getClaims: async () => ({ data: { claims: { sub: USER } } }) }, from };
  return updates;
}

const picked: Progress = { ...emptyProgress, jobMode: "operator", plantFocus: { kind: "plant", key: "hanbit-2" } };

describe("진도 저장 → profiles 사본", () => {
  afterEach(() => vi.restoreAllMocks());

  it("job_mode와 노형·발전소 선택을 한 번에 쓴다", async () => {
    const updates = fake([]);
    expect(await supabaseProgressStore.save(picked)).toBe(true);
    expect(updates).toEqual([{ job_mode: "operator", plant_focus_kind: "plant", plant_focus_key: "hanbit-2" }]);
  });
  it("선택 안 함이면 두 열을 비운다", async () => {
    const updates = fake([]);
    await supabaseProgressStore.save({ ...emptyProgress, jobMode: "other" });
    expect(updates).toEqual([{ job_mode: "other", plant_focus_kind: null, plant_focus_key: null }]);
  });
  it("열이 없는 DB(마이그레이션 025 전)는 기록을 남기고 job_mode만 쓴다, 진도 저장은 성공", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const updates = fake([{ code: "PGRST204", message: "Could not find the 'plant_focus_key' column" }]);
    expect(await supabaseProgressStore.save(picked)).toBe(true);
    expect(updates[1]).toEqual({ job_mode: "operator" });
    expect(log).toHaveBeenCalledWith(expect.stringContaining("PGRST204"));
  });
});
