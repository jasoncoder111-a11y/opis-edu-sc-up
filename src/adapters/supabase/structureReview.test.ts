import { beforeEach, describe, expect, it, vi } from "vitest";

const session = vi.hoisted(() => ({ current: null as unknown }));
vi.mock("./adminSession", () => ({ staffSession: async () => session.current }));

import { supabaseStructureReview } from "./structureReview";

const EVENT = "00000000-0000-0000-0000-0000000000e1";

function fakeSession(result: { data: unknown; error: { code: string } | null }) {
  const rpc = vi.fn(async () => result);
  const from = vi.fn();
  return { supabase: { rpc, from }, userId: "00000000-0000-0000-0000-0000000000a1" };
}

describe("구조화 검수 어댑터 게시·내리기", () => {
  beforeEach(() => {
    session.current = null;
  });

  it("스태프 세션이 아니면 denied", async () => {
    expect(await supabaseStructureReview.apply(EVENT, "publish")).toEqual({ ok: false, reason: "denied" });
  });
  it("DB 함수 review_structure 한 번으로 바꾸고 표를 직접 쓰지 않는다", async () => {
    const s = fakeSession({ data: 7, error: null });
    session.current = s;
    expect(await supabaseStructureReview.apply(EVENT, "publish")).toEqual({ ok: true, changed: 7 });
    expect(s.supabase.rpc).toHaveBeenCalledTimes(1);
    expect(s.supabase.rpc).toHaveBeenCalledWith("review_structure", { p_event_id: EVENT, p_action: "publish" });
    expect(s.supabase.from).not.toHaveBeenCalled();
  });
  it("바뀐 행이 없으면 changed 0", async () => {
    session.current = fakeSession({ data: 0, error: null });
    expect(await supabaseStructureReview.apply(EVENT, "unpublish")).toEqual({ ok: true, changed: 0 });
  });
  it("DB가 스태프 아님(42501)으로 거절하면 denied", async () => {
    session.current = fakeSession({ data: null, error: { code: "42501" } });
    expect(await supabaseStructureReview.apply(EVENT, "publish")).toEqual({ ok: false, reason: "denied" });
  });
  it("함수가 아직 없는 DB(PGRST202)나 그 밖의 오류는 failed (표를 따로 쓰지 않음)", async () => {
    for (const code of ["PGRST202", "22023", "40P01"]) {
      const s = fakeSession({ data: null, error: { code } });
      session.current = s;
      expect(await supabaseStructureReview.apply(EVENT, "publish")).toEqual({ ok: false, reason: "failed" });
      expect(s.supabase.from).not.toHaveBeenCalled();
    }
  });
});
