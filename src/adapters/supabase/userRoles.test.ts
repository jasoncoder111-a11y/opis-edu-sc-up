import { beforeEach, describe, expect, it, vi } from "vitest";

const session = vi.hoisted(() => ({ current: null as unknown }));
vi.mock("./adminSession", () => ({ adminSessionWithUser: async () => session.current }));

import { supabaseUserRoleAdmin, toRegisteredUsers } from "./userRoles";

const ME = "00000000-0000-0000-0000-0000000000a1";
const OTHER = "00000000-0000-0000-0000-0000000000a2";
const listRows = [
  { id: ME, email: "boss@example.test", display_name: "boss", role: "admin", created_at: "2026-12-10T00:00:00Z" },
  { id: OTHER, email: "kim@example.test", display_name: null, role: "learner", created_at: "2026-12-09T00:00:00Z" },
];
const profileRows = listRows.map((r) => ({ id: r.id, display_name: r.display_name, role: r.role, created_at: r.created_at }));

function fakeSession(rpcResult: { data: unknown; error: { code: string } | null }, profiles?: { data: unknown; error: unknown }) {
  const rpc = vi.fn(async () => rpcResult);
  const order = vi.fn(async () => profiles ?? { data: null, error: { code: "unexpected" } });
  const from = vi.fn(() => ({ select: () => ({ order }) }));
  return { supabase: { rpc, from }, userId: ME };
}

describe("사용자 역할 어댑터 목록", () => {
  beforeEach(() => {
    session.current = null;
  });

  it("행을 화면용 사용자로 바꾸고 본인을 표시한다", () => {
    expect(toRegisteredUsers(listRows, ME)).toEqual([
      { id: ME, email: "boss@example.test", displayName: "boss", role: "admin", createdAt: "2026-12-10T00:00:00Z", isMe: true },
      { id: OTHER, email: "kim@example.test", displayName: null, role: "learner", createdAt: "2026-12-09T00:00:00Z", isMe: false },
    ]);
  });
  it("이메일이 없는 행은 null로 둔다", () => {
    expect(toRegisteredUsers(profileRows, ME).map((u) => u.email)).toEqual([null, null]);
  });
  it("관리자 세션이 아니면 null", async () => {
    expect(await supabaseUserRoleAdmin.load()).toBeNull();
  });
  it("admin_list_users로 이메일까지 읽는다 (profiles 표는 읽지 않음)", async () => {
    const s = fakeSession({ data: listRows, error: null });
    session.current = s;
    const users = await supabaseUserRoleAdmin.load();
    expect(s.supabase.rpc).toHaveBeenCalledWith("admin_list_users");
    expect(s.supabase.from).not.toHaveBeenCalled();
    expect(users?.map((u) => u.email)).toEqual(["boss@example.test", "kim@example.test"]);
  });
  it("DB가 관리자 아님(42501)으로 거절하면 null", async () => {
    session.current = fakeSession({ data: null, error: { code: "42501" } });
    expect(await supabaseUserRoleAdmin.load()).toBeNull();
  });
  it("함수가 아직 없는 DB(PGRST202)에서는 이메일 없이 profiles로 읽는다", async () => {
    const s = fakeSession({ data: null, error: { code: "PGRST202" } }, { data: profileRows, error: null });
    session.current = s;
    const users = await supabaseUserRoleAdmin.load();
    expect(s.supabase.from).toHaveBeenCalledWith("profiles");
    expect(users?.map((u) => [u.id, u.email, u.isMe])).toEqual([
      [ME, null, true],
      [OTHER, null, false],
    ]);
  });
  it("그 밖의 오류는 이메일이 담기지 않은 고정 문구로 던진다", async () => {
    session.current = fakeSession({ data: null, error: { code: "XX000" } });
    await expect(supabaseUserRoleAdmin.load()).rejects.toThrow("사용자 목록을 불러오지 못했어요");
  });
});
